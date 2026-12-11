// Pure rule: what the caps check reports for each tree and each change of caps. Each row is a way a piece could
// grow back unnoticed; if a row fails, the catraca has a hole.
import { describe, expect, it } from "vitest"
import { type Caps, judge, parseCaps, type Size, sizeOf } from "../src/checks/limits.js"

const caps: Caps = { "WORKFLOW.md": { maxBytes: 100 }, dispatcher: { maxLines: 10 } }
const size = (maxBytes: number, maxLines: number): Size => ({ maxBytes, maxLines })

describe("judge", () => {
  it.each([
    ["nothing exists yet", caps, {}, {}, []],
    ["under every cap", caps, { "WORKFLOW.md": size(100, 1), dispatcher: size(999, 10) }, {}, []],
    ["a file over its byte cap", caps, { "WORKFLOW.md": size(101, 1) }, {}, ["WORKFLOW.md: 101 bytes, over its cap of 100. Take something out before adding."]],
    ["a folder over its line cap", caps, { dispatcher: size(5, 11) }, {}, ["dispatcher: 11 lines, over its cap of 10. Take something out before adding."]],
    ["a cap goes down", { ...caps, "WORKFLOW.md": { maxBytes: 50 } }, {}, caps, []],
    ["a cap goes up", { ...caps, dispatcher: { maxLines: 11 } }, {}, caps, ["dispatcher: the lines cap went up from 10 to 11. Caps only go down."]],
    ["a cap is removed", { "WORKFLOW.md": { maxBytes: 100 } }, {}, caps, ["dispatcher: the lines cap (10) was removed. Caps only go down."]],
    ["a new cap is added", { ...caps, "a.md": { maxBytes: 5 } }, {}, caps, []],
  ] as const)("%s", (_, now, sizes, base, expected) => {
    expect(judge(now, new Map(Object.entries(sizes)), base).map((f) => f.message)).toEqual(expected)
  })
})

// Contract: the config callers write. A wrong config must fail loudly, never pass as "no caps".
describe("parseCaps", () => {
  it.each([
    [undefined, { caps: {} }],
    [{ "a.md": { maxBytes: 5 } }, { caps: { "a.md": { maxBytes: 5 } } }],
    [[], { error: "limits must be an object of paths" }],
    [{ "a.md": 5 }, { error: "limits.a.md must be an object" }],
    [{ "a.md": { maxWords: 5 } }, { error: 'limits.a.md: unknown measure "maxWords", use maxBytes or maxLines' }],
    [{ "a.md": { maxBytes: 0 } }, { error: "limits.a.md.maxBytes must be a positive integer" }],
    [{ error: { maxBytes: 5 } }, { caps: { error: { maxBytes: 5 } } }],
  ])("%j", (value, expected) => {
    expect(parseCaps(value)).toEqual(expected)
  })
})

it("sizeOf counts UTF-8 bytes and non-blank lines across files", () => {
  expect(sizeOf(["ação\n\n  \nb\n", "c"])).toEqual({ maxBytes: 14, maxLines: 3 })
})
