// Pure rule: when a proportion fails a change. Each row is a way tests or comments could grow past their cap
// unnoticed, or a way an honest change could be stopped.
import { describe, expect, it } from "vitest"
import type { Tree } from "../src/core/check.js"
import { judge, parseRule, ratio, weigh } from "../src/checks/ratio.js"

const of = (part: number, whole: number) => ({ part, whole })

describe("judge", () => {
  it.each([
    ["under the cap, going up", of(90, 100), of(50, 100), 1, 1, false],
    ["over the cap, on a first run", of(150, 100), undefined, 1, undefined, true],
    ["over the cap, and higher than before", of(160, 100), of(150, 100), 1, 1, true],
    ["over the cap, but lower than before", of(140, 100), of(150, 100), 1, 1, false],
    ["over the cap, and as it was", of(150, 100), of(150, 100), 1, 1, false],
    ["the whole shrinks under the same part", of(150, 90), of(150, 100), 1, 1, true],
    ["a part with no whole at all", of(10, 0), of(0, 0), 1, 1, true],
    ["more of a part that has no whole", of(2, 0), of(1, 0), 1, 1, true],
    ["a rise too small to show when rounded", of(100000001, 100000000), of(100000002, 100000001), 0.5, 0.5, true],
    ["a cap of zero, and nothing to hold", of(0, 100), of(0, 100), 0, 0, false],
    ["nothing to measure", of(0, 0), undefined, 1, undefined, false],
  ] as const)("%s", (_, now, before, max, baseMax, fails) => {
    expect(judge("tests", now, before, max, baseMax).length > 0).toBe(fails)
  })

  it("says the numbers a person needs to act, for each proportion", () => {
    expect(judge("tests", of(160, 100), of(150, 100), 1, 1).map((f) => f.message)).toEqual([
      "Tests are 1.600 (160 over 100) lines per line of logic, up from 1.500 (150 over 100), over the cap of 1. A test stays only if its failure would find a bug: take tests out, or prove the same with fewer.",
    ])
    expect(judge("comments", of(30, 100), undefined, 0.2, undefined).map((f) => f.message)).toEqual([
      "Comments are 0.300 (30 over 100) lines per line of logic, over the cap of 0.2. A comment stays only if it says a why the code cannot show: take comments out, or let the code say it.",
    ])
  })

  it.each([
    ["the cap goes down", 0.8, 1, []],
    ["the cap goes up", 1.2, 1, ["Tests per logic: the cap went up from 1 to 1.2. Caps only go down."]],
  ] as const)("%s", (_, max, baseMax, expected) => {
    expect(judge("tests", of(0, 100), of(0, 100), max, baseMax).map((f) => f.message)).toEqual(expected)
  })
})

const file = (all: number, comments = 0) => ({ all, comments })
const LINES = new Map([
  ["src/a.ts", file(100, 10)],
  ["src/a.test.ts", file(30, 2)],
  ["test/b.ts", file(20)],
  ["test/fixture.json", file(500)],
  ["README.md", file(40)],
  ["dist/cli.mjs", file(900, 300)],
])
const RULE = { tests: { files: ["**/*.test.ts", "test/**"], max: 1 }, comments: { max: 1 }, ignore: ["dist/**"] }

// Both proportions are against the code lines of the logic, so that taking tests out never moves the comments
// and taking comments out never moves the tests.
it("weigh counts only code, sorts tests by their globs and leaves out what is ignored", () => {
  expect(weigh(LINES, RULE)).toEqual({ tests: of(50, 90), comments: of(10, 90) })
})

// The check whole, on what a change could do to its own rule.
describe("run", () => {
  const tree = (lines: typeof LINES): Tree => ({ read: () => undefined, files: () => [], mentions: () => false, lines: () => lines })
  const more = new Map([...LINES, ["src/more.test.ts", file(100)]])
  const messages = (config: unknown, baseConfig: unknown, head = LINES) => {
    const result = ratio.run({ head: tree(head), base: tree(LINES), added: () => [], config, baseConfig })
    return "error" in result ? [result.error] : result.findings.map((f) => f.message)
  }
  it("reports higher ratios for review without blocking threshold changes", () => {
    const config = { tests: { ...RULE.tests, max: 1.1 } }
    const result = ratio.run({ head: tree(more), base: tree(LINES), added: () => [], config, baseConfig: RULE, warnOnLines: true })
    if ("error" in result) throw Error(result.error)
    expect(result.findings.map((f) => f.warning)).toEqual([true])
  })

  const strict = { ...RULE, tests: { ...RULE.tests, max: 0.1 } }

  it.each([
    ["nothing changed, over the cap", strict, strict, LINES, 0],
    ["tests grew, over the cap", strict, strict, more, 1],
    ["tests grew, and the change stopped counting them", { ...strict, tests: { files: ["test/**"], max: 0.1 } }, strict, more, 1],
    ["one cap was removed", { ...RULE, comments: undefined }, RULE, LINES, 1],
    ["the whole section was removed", undefined, RULE, LINES, 2],
    ["no cap at all, now or before", undefined, undefined, LINES, 1],
  ] as const)("%s", (_, config, baseConfig, head, count) => {
    expect(messages(config, baseConfig, head)).toHaveLength(count)
  })
})

// Contract: the config callers write. A wrong config must fail loudly, never pass as "no cap".
describe("parseRule", () => {
  const tests = { files: ["test/**"], max: 0.5 }
  it.each([
    [undefined, { rule: undefined }],
    [{ tests }, { rule: { ignore: [], tests, comments: undefined } }],
    [{ comments: { max: 0.1 }, ignore: ["dist/**"] }, { rule: { ignore: ["dist/**"], tests: undefined, comments: { max: 0.1 } } }],
    [[], { error: "ratio must be an object" }],
    [{ ignore: [] }, { error: "ratio needs a cap: tests, comments or both" }],
    [{ tests: { max: 1 } }, { error: "ratio.tests.files must list the globs of the test files" }],
    [{ tests: { files: ["test/**"], max: -1 } }, { error: "ratio.tests.max must be a number, zero or more" }],
    [{ tests: { files: ["test/**"], max: 1, min: 0 } }, { error: "ratio.tests must be an object with files and max" }],
    [{ comments: 0.1 }, { error: "ratio.comments must be an object with max" }],
    [{ comments: { max: -1 } }, { error: "ratio.comments.max must be a number, zero or more" }],
    [{ tests, ignore: "dist" }, { error: "ratio.ignore must be a list of globs" }],
    [{ tests, max: 1 }, { error: 'ratio: unknown key "max", use tests, comments or ignore' }],
  ])("%j", (value, expected) => {
    expect(parseRule(value)).toEqual(expected)
  })
})
