// Pure rule: what the caps check reports for each tree and each change of caps. Each row is a way a piece could
// grow back unnoticed; if a row fails, the catraca has a hole.
import { describe, expect, it } from "vitest"
import { type Caps, codeUnder, limits, judge, judgeFiles, parseCaps, type Size, sizeOf } from "../src/checks/limits.js"

const caps: Caps = { "WORKFLOW.md": { maxBytes: 100 }, dispatcher: { maxLines: 10 } }
const size = (maxBytes: number, maxLines: number): Size => ({ maxBytes, maxLines })

describe("judge", () => {
  it.each([
    ["nothing exists yet", caps, {}, {}, []],
    ["under every cap", caps, { "WORKFLOW.md": size(100, 1), dispatcher: size(999, 10) }, {}, []],
    ["a file over its byte cap", caps, { "WORKFLOW.md": size(101, 1) }, {}, ["WORKFLOW.md: 101 bytes, over its cap of 100. Take something out before adding."]],
    ["a folder over its line cap", caps, { dispatcher: size(5, 11) }, {}, ["dispatcher: 11 lines, over its cap of 10. Take something out before adding."]],
    ["a cap goes down", { ...caps, "WORKFLOW.md": { maxBytes: 50 } }, {}, caps, []],
    ["a cap goes up", { ...caps, dispatcher: { maxLines: 11 } }, {}, caps, ["dispatcher: the cap on lines went up from 10 to 11. Caps only go down."]],
    ["a cap is removed", { "WORKFLOW.md": { maxBytes: 100 } }, {}, caps, ["dispatcher: the cap on lines (10) was removed. Caps only go down."]],
    ["a new cap is added", { ...caps, "a.md": { maxBytes: 5 } }, {}, caps, []],
    ["the cap for one file goes up", { src: { maxFileLines: 300 } }, {}, { src: { maxFileLines: 200 } }, ["src: the cap on lines in one file went up from 200 to 300. Caps only go down."]],
  ] as const)("%s", (_, now, sizes, base, expected) => {
    expect(judge(now, new Map(Object.entries(sizes)), base).map((f) => f.message)).toEqual(expected)
  })
})

// Pure rule: an advisory folder cap speaks of the change, not of the debt. A byte cap never looks back.
describe("judge with warnings", () => {
  it.each([
    ["grows over the cap", size(5, 11), size(5, 10), ["dispatcher: 11 lines, up from 10, over its cap of 10."]],
    ["already over, and grows", size(5, 13), size(5, 12), ["dispatcher: 13 lines, up from 12, over its cap of 10."]],
    ["already over, and stays", size(5, 12), size(5, 12), []],
    ["already over, and shrinks", size(5, 11), size(5, 12), []],
    ["grows under the cap", size(5, 10), size(5, 9), []],
    ["is new, or has no base", size(5, 11), undefined, ["dispatcher: 11 lines, over its cap of 10."]],
    ["is over its byte cap and shrinks", size(101, 1), size(102, 1), ["dispatcher: 101 bytes, over its cap of 100. Take something out before adding."]],
  ] as const)("a folder that %s", (_, now, before, expected) => {
    const found = judge({ dispatcher: { maxBytes: 100, maxLines: 10 } }, new Map([["dispatcher", now]]), {}, true, new Map(before ? [["dispatcher", before]] : []))
    expect(found.map((f) => f.message)).toEqual(expected)
  })
})

// Contract: the config callers write. A wrong config must fail loudly, never pass as "no caps".
describe("parseCaps", () => {
  it.each([
    [undefined, { caps: {} }],
    [{ "a.md": { maxBytes: 5 } }, { caps: { "a.md": { maxBytes: 5 } } }],
    [[], { error: "limits must be an object of paths" }],
    [{ "a.md": 5 }, { error: "limits.a.md must be an object" }],
    [{ "a.md": { maxWords: 5 } }, { error: 'limits.a.md: unknown measure "maxWords", use maxBytes, maxLines, maxFileLines' }],
    [{ src: { maxFileLines: 300 } }, { caps: { src: { maxFileLines: 300 } } }],
    [{ "a.md": { maxBytes: 0 } }, { error: "limits.a.md.maxBytes must be a positive integer" }],
    [{ error: { maxBytes: 5 } }, { caps: { error: { maxBytes: 5 } } }],
  ])("%j", (value, expected) => {
    expect(parseCaps(value)).toEqual(expected)
  })
})

it("sizeOf counts UTF-8 bytes and non-blank lines across files", () => {
  expect(sizeOf(["ação\n\n  \nb\n", "c"])).toEqual({ maxBytes: 14, maxLines: 3 })
})

// Pure rule: the cap on one file. A repository adopts it with files already over it, so only growth fails.
describe("judgeFiles", () => {
  const files = (entries: Record<string, number>) => new Map(Object.entries(entries))
  it.each([
    ["every file fits", { "src/a.ts": 100 }, { "src/a.ts": 90 }, []],
    ["a new file over the cap", { "src/big.ts": 101 }, {}, ["src/big.ts: 101 lines, over the cap of 100 for one file. Split it by what it does, or take something out."]],
    ["a first run, with no base to excuse it", { "src/big.ts": 101 }, undefined, ["src/big.ts: 101 lines, over the cap of 100 for one file. Split it by what it does, or take something out."]],
    ["a file over the cap that grew", { "src/big.ts": 501 }, { "src/big.ts": 500 }, ["src/big.ts: 501 lines, up from 500, over the cap of 100 for one file. Split it by what it does, or take something out."]],
    ["a file over the cap left as it was", { "src/big.ts": 500 }, { "src/big.ts": 500 }, []],
    ["a file over the cap that shrank", { "src/big.ts": 400 }, { "src/big.ts": 500 }, []],
  ])("%s", (_, now, before, expected) => {
    expect(judgeFiles(100, files(now), before === undefined ? undefined : files(before)).map((f) => f.message)).toEqual(expected)
  })
})

it("codeUnder gives the code files of a path, and of the whole repository for a dot", () => {
  const lines = new Map(Object.entries({ "src/a.ts": 10, "src/deep/b.ts": 20, "src/data.json": 900, "srcs/c.ts": 30, "README.md": 40 }).map(([file, all]) => [file, { all, comments: 0 }]))
  for (const path of ["src", "src/", "./src"]) expect(Object.fromEntries(codeUnder(lines, path))).toEqual({ "src/a.ts": 10, "src/deep/b.ts": 20 })
  expect([...codeUnder(lines, ".").keys()].sort()).toEqual(["src/a.ts", "src/deep/b.ts", "srcs/c.ts"])
})

// Contract: the run compares a folder with the base only when line counts are advisory.
it.each([[true, 0], [undefined, 1]] as const)("a folder over its cap that did not grow, with warnOnLines=%s", (warnOnLines, expected) => {
  const tree = { read: () => "a\nb", files: () => ["src/a.ts"], mentions: () => false, lines: () => new Map() }
  const config = { src: { maxLines: 1 } }
  const result = limits.run({ head: tree, base: tree, added: () => [], config, baseConfig: config, warnOnLines })
  expect("error" in result ? result.error : result.findings.length).toBe(expected)
})

// Contract: byte budgets still fail a run that also has line warnings.
it.each([
  [undefined, 0, 7],
  [true, 2, 3],
] as const)("mixed limits with warnOnLines=%s", (warnOnLines, warnings, errors) => {
  const head = {
    read: () => "aa\nbb", files: () => ["a.ts"], mentions: () => false,
    lines: () => new Map([["a.ts", { all: 2, comments: 0 }]]),
  }
  const config = { "a.ts": { maxLines: 1, maxBytes: 3, maxFileLines: 1 } }
  const baseConfig = { "a.ts": { maxBytes: 2 }, old: { maxBytes: 1, maxLines: 1, maxFileLines: 1 } }
  const result = limits.run({ head, base: undefined, added: () => [], config, baseConfig, warnOnLines })
  if ("error" in result) throw Error(result.error)
  expect(result.findings.filter((f) => f.warning)).toHaveLength(warnings)
  expect(result.findings.filter((f) => !f.warning)).toHaveLength(errors)
})
