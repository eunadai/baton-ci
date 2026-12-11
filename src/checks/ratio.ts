import type { Check, Finding } from "../core/check.js"
import { matcher } from "../core/glob.js"
import { languageOf } from "../core/source.js"

// Test lines per line of logic, over the whole repository as the change leaves it. Above the cap, the ratio
// cannot go up: a change that takes tests out always passes, and one that adds more test than logic does not.
// The cap only goes down.

export interface Rule {
  // Globs of the test files. Every other code file is logic.
  readonly tests: ReadonlyArray<string>
  // Globs counted as neither: generated code, bundles.
  readonly ignore: ReadonlyArray<string>
  readonly max: number
}
export interface Weight {
  readonly tests: number
  readonly logic: number
}

const globs = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((glob) => typeof glob === "string")

export const parseRule = (value: unknown): { readonly rule: Rule | undefined } | { readonly error: string } => {
  if (value === undefined) return { rule: undefined }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "ratio must be an object" }
  const { tests, ignore = [], max, ...rest } = value as Record<string, unknown>
  const unknown = Object.keys(rest)[0]
  if (unknown !== undefined) return { error: `ratio: unknown key "${unknown}", use tests, ignore or max` }
  if (!globs(tests) || tests.length === 0) return { error: "ratio.tests must list the globs of the test files" }
  if (!globs(ignore)) return { error: "ratio.ignore must be a list of globs" }
  if (typeof max !== "number" || !Number.isFinite(max) || max <= 0) return { error: "ratio.max must be a positive number" }
  return { rule: { tests, ignore, max } }
}

// Only code counts, on both sides: a fixture or a snapshot is data, and a document is neither.
export const weigh = (lines: ReadonlyMap<string, number>, rule: Rule): Weight => {
  const isTest = matcher(rule.tests)
  const ignored = matcher(rule.ignore)
  let tests = 0
  let logic = 0
  for (const [path, count] of lines) {
    if (ignored(path) || languageOf(path)?.identifiers !== true) continue
    if (isTest(path)) tests += count
    else logic += count
  }
  return { tests, logic }
}

export const ratioOf = ({ tests, logic }: Weight): number => (logic === 0 ? (tests === 0 ? 0 : Number.POSITIVE_INFINITY) : tests / logic)
const shown = (ratio: number): string => (Number.isFinite(ratio) ? ratio.toFixed(2) : "no logic at all")

export const judge = (now: Weight, before: Weight | undefined, max: number, baseMax: number | undefined): ReadonlyArray<Finding> => {
  const findings: Array<Finding> = []
  const ratio = ratioOf(now)
  if (ratio > max && (before === undefined || ratio > ratioOf(before))) {
    const from = before === undefined ? "" : `, up from ${shown(ratioOf(before))}`
    findings.push({
      message: `Tests are ${shown(ratio)} lines per line of logic (${now.tests} over ${now.logic})${from}, over the cap of ${max}. A test stays only if its failure would find a bug: take tests out, or prove the same with fewer.`,
    })
  }
  if (baseMax !== undefined && max > baseMax) findings.push({ message: `The cap went up from ${baseMax} to ${max}. Caps only go down.` })
  return findings
}

export const ratio: Check = {
  name: "ratio",
  title: "Tests per logic",
  run: ({ head, base, config, baseConfig }) => {
    const parsed = parseRule(config)
    if ("error" in parsed) return parsed
    const parsedBase = parseRule(baseConfig)
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` }
    const { rule } = parsed
    if (rule === undefined) {
      if (parsedBase.rule === undefined) return { error: "ratio needs the globs of the test files (tests) and a cap (max)" }
      return { findings: [{ message: `The cap (${parsedBase.rule.max}) was removed. Caps only go down.` }] }
    }
    // What counts as a test is read from the base, so a change cannot pass by renaming what it measures.
    const counted = parsedBase.rule ?? rule
    const now = weigh(head.lines(), counted)
    const before = base === undefined ? undefined : weigh(base.lines(), counted)
    const row = (label: string, weight: Weight) => ({ cells: [label, String(weight.tests), String(weight.logic), shown(ratioOf(weight))] })
    const rows = [row("After this change", now), ...(before === undefined ? [] : [row("Before", before)]), { cells: ["Cap", "", "", String(rule.max)] }]
    return { findings: judge(now, before, rule.max, parsedBase.rule?.max), table: { header: ["", "Tests", "Logic", "Tests per logic"], rows } }
  },
}
