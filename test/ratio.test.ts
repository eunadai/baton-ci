// Pure rule: when the proportion of tests fails a change. Each row is a way a suite could grow past its cap
// unnoticed, or a way an honest change could be stopped.
import { describe, expect, it } from "vitest"
import { judge, parseRule, weigh } from "../src/checks/ratio.js"

const weight = (tests: number, logic: number) => ({ tests, logic })

describe("judge", () => {
  it.each([
    ["under the cap, going up", weight(90, 100), weight(50, 100), 1, 1, false],
    ["over the cap, on a first run", weight(150, 100), undefined, 1, undefined, true],
    ["over the cap, and higher than before", weight(160, 100), weight(150, 100), 1, 1, true],
    ["over the cap, but lower than before", weight(140, 100), weight(150, 100), 1, 1, false],
    ["over the cap, and as it was", weight(150, 100), weight(150, 100), 1, 1, false],
    ["logic taken out from under the same tests", weight(150, 90), weight(150, 100), 1, 1, true],
    ["tests and no logic at all", weight(10, 0), weight(0, 0), 1, 1, true],
    ["nothing to measure", weight(0, 0), undefined, 1, undefined, false],
  ] as const)("%s", (_, now, before, max, baseMax, fails) => {
    expect(judge(now, before, max, baseMax).length > 0).toBe(fails)
  })

  it("says the numbers a person needs to act", () => {
    expect(judge(weight(160, 100), weight(150, 100), 1, 1).map((f) => f.message)).toEqual([
      "Tests are 1.60 lines per line of logic (160 over 100), up from 1.50, over the cap of 1. A test stays only if its failure would find a bug: take tests out, or prove the same with fewer.",
    ])
  })

  it.each([
    ["the cap goes down", 0.8, 1, []],
    ["the cap goes up", 1.2, 1, ["The cap went up from 1 to 1.2. Caps only go down."]],
  ] as const)("%s", (_, max, baseMax, expected) => {
    expect(judge(weight(0, 100), weight(0, 100), max, baseMax).map((f) => f.message)).toEqual(expected)
  })
})

it("weigh counts only code, sorts it by the test globs and leaves out what is ignored", () => {
  const lines = new Map([
    ["src/a.ts", 100],
    ["src/a.test.ts", 30],
    ["test/b.ts", 20],
    ["test/fixture.json", 500],
    ["README.md", 40],
    ["dist/cli.mjs", 900],
  ])
  expect(weigh(lines, { tests: ["**/*.test.ts", "test/**"], ignore: ["dist/**"], max: 1 })).toEqual(weight(50, 100))
})

// Contract: the config callers write. A wrong config must fail loudly, never pass as "no cap".
describe("parseRule", () => {
  it.each([
    [undefined, { rule: undefined }],
    [{ tests: ["test/**"], max: 0.5 }, { rule: { tests: ["test/**"], ignore: [], max: 0.5 } }],
    [[], { error: "ratio must be an object" }],
    [{ max: 1 }, { error: "ratio.tests must list the globs of the test files" }],
    [{ tests: [], max: 1 }, { error: "ratio.tests must list the globs of the test files" }],
    [{ tests: ["test/**"], ignore: "dist", max: 1 }, { error: "ratio.ignore must be a list of globs" }],
    [{ tests: ["test/**"], max: 0 }, { error: "ratio.max must be a positive number" }],
    [{ tests: ["test/**"], max: 1, min: 0 }, { error: 'ratio: unknown key "min", use tests, ignore or max' }],
  ])("%j", (value, expected) => {
    expect(parseRule(value)).toEqual(expected)
  })
})
