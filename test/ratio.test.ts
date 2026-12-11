// Pure rule: when a proportion fails a change. Each row is a way tests or comments could grow past their cap
// unnoticed, or a way an honest change could be stopped.
import { describe, expect, it } from "vitest"
import { judge, parseRule, weigh } from "../src/checks/ratio.js"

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
    ["nothing to measure", of(0, 0), undefined, 1, undefined, false],
  ] as const)("%s", (_, now, before, max, baseMax, fails) => {
    expect(judge("tests", now, before, max, baseMax).length > 0).toBe(fails)
  })

  it("says the numbers a person needs to act, for each proportion", () => {
    expect(judge("tests", of(160, 100), of(150, 100), 1, 1).map((f) => f.message)).toEqual([
      "Tests are 1.60 (160 over 100) lines per line of logic, up from 1.50 (150 over 100), over the cap of 1. A test stays only if its failure would find a bug: take tests out, or prove the same with fewer.",
    ])
    expect(judge("comments", of(30, 100), undefined, 0.2, undefined).map((f) => f.message)).toEqual([
      "Comments are 0.30 (30 over 100) lines per line of code, over the cap of 0.2. A comment stays only if it says a why the code cannot show: take comments out, or let the code say it.",
    ])
  })

  it.each([
    ["the cap goes down", 0.8, 1, []],
    ["the cap goes up", 1.2, 1, ["Tests per logic: the cap went up from 1 to 1.2. Caps only go down."]],
  ] as const)("%s", (_, max, baseMax, expected) => {
    expect(judge("tests", of(0, 100), of(0, 100), max, baseMax).map((f) => f.message)).toEqual(expected)
  })
})

it("weigh counts only code, sorts tests by their globs and leaves out what is ignored", () => {
  const file = (all: number, comments = 0) => ({ all, comments })
  const lines = new Map([
    ["src/a.ts", file(100, 10)],
    ["src/a.test.ts", file(30, 2)],
    ["test/b.ts", file(20)],
    ["test/fixture.json", file(500)],
    ["README.md", file(40)],
    ["dist/cli.mjs", file(900, 300)],
  ])
  expect(weigh(lines, { tests: { files: ["**/*.test.ts", "test/**"], max: 1 }, ignore: ["dist/**"] })).toEqual({
    tests: of(50, 100),
    comments: of(12, 138),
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
    [{ tests: { files: ["test/**"], max: 0 } }, { error: "ratio.tests.max must be a positive number" }],
    [{ tests: { files: ["test/**"], max: 1, min: 0 } }, { error: "ratio.tests must be an object with files and max" }],
    [{ comments: 0.1 }, { error: "ratio.comments must be an object with max" }],
    [{ comments: { max: -1 } }, { error: "ratio.comments.max must be a positive number" }],
    [{ tests, ignore: "dist" }, { error: "ratio.ignore must be a list of globs" }],
    [{ tests, max: 1 }, { error: 'ratio: unknown key "max", use tests, comments or ignore' }],
  ])("%j", (value, expected) => {
    expect(parseRule(value)).toEqual(expected)
  })
})
