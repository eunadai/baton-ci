import type { Check, Finding, Lines } from "../core/check.js"
import { matcher } from "../core/glob.js"
import { languageOf } from "../core/source.js"

// Two proportions over the whole repository as the change leaves it, both against the code lines of the logic
// (the code files that are not tests): the lines of the test files, and the comment lines of the logic. Above
// its cap, a proportion cannot go up: a change that takes tests or comments out always passes, and one that
// adds them faster than the logic they serve does not. A cap only goes down.

export interface Rule {
  // Globs counted in neither proportion: generated code, bundles.
  readonly ignore: ReadonlyArray<string>
  // `files` are the globs of the test files. Every other code file is logic.
  readonly tests?: { readonly files: ReadonlyArray<string>; readonly max: number }
  readonly comments?: { readonly max: number }
}
// `part` lines for every `whole` lines.
export interface Proportion {
  readonly part: number
  readonly whole: number
}

const MEASURES = {
  tests: { title: "Tests per logic", part: "Tests", whole: "logic", keep: "A test stays only if its failure would find a bug: take tests out, or prove the same with fewer." },
  comments: { title: "Comments per logic", part: "Comments", whole: "logic", keep: "A comment stays only if it says a why the code cannot show: take comments out, or let the code say it." },
} as const
type Measure = keyof typeof MEASURES

const isGlobs = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((glob) => typeof glob === "string")
const isCap = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const extra = (value: Record<string, unknown>, known: ReadonlyArray<string>): string | undefined => Object.keys(value).find((key) => !known.includes(key))

export const parseRule = (value: unknown): { readonly rule: Rule | undefined } | { readonly error: string } => {
  if (value === undefined) return { rule: undefined }
  if (!isObject(value)) return { error: "ratio must be an object" }
  const { ignore = [], tests, comments } = value
  const unknown = extra(value, ["ignore", "tests", "comments"])
  if (unknown !== undefined) return { error: `ratio: unknown key "${unknown}", use tests, comments or ignore` }
  if (!isGlobs(ignore)) return { error: "ratio.ignore must be a list of globs" }
  if (tests === undefined && comments === undefined) return { error: "ratio needs a cap: tests, comments or both" }
  if (tests !== undefined) {
    if (!isObject(tests) || extra(tests, ["files", "max"]) !== undefined) return { error: "ratio.tests must be an object with files and max" }
    if (!isGlobs(tests.files) || tests.files.length === 0) return { error: "ratio.tests.files must list the globs of the test files" }
    if (!isCap(tests.max)) return { error: "ratio.tests.max must be a number, zero or more" }
  }
  if (comments !== undefined) {
    if (!isObject(comments) || extra(comments, ["max"]) !== undefined) return { error: "ratio.comments must be an object with max" }
    if (!isCap(comments.max)) return { error: "ratio.comments.max must be a number, zero or more" }
  }
  return { rule: { ignore, tests, comments } as Rule }
}

// Only code files count: a document is neither test nor logic. Both proportions share one whole, the code lines
// of the logic, so taking tests out never moves the comments, and taking comments out never moves the tests.
export const weigh = (lines: ReadonlyMap<string, Lines>, rule: Rule): Readonly<Record<Measure, Proportion>> => {
  const isTest = matcher(rule.tests?.files ?? [])
  const ignored = matcher(rule.ignore)
  let [tests, comments, logic] = [0, 0, 0]
  for (const [path, file] of lines) {
    if (ignored(path) || languageOf(path)?.identifiers !== true) continue
    if (isTest(path)) tests += file.all
    else [comments, logic] = [comments + file.comments, logic + file.all - file.comments]
  }
  return { tests: { part: tests, whole: logic }, comments: { part: comments, whole: logic } }
}

// Compared as fractions of whole numbers, never as rounded ones. With no logic at all, more of the part is more.
const over = ({ part, whole }: Proportion, max: number): boolean => part > max * whole
const higher = (now: Proportion, before: Proportion): boolean => {
  const [left, right] = [BigInt(now.part) * BigInt(before.whole), BigInt(before.part) * BigInt(now.whole)]
  return left === right ? now.whole === 0 && before.whole === 0 && now.part > before.part : left > right
}
const shown = ({ part, whole }: Proportion): string => `${whole === 0 ? (part === 0 ? "0" : "all of it") : (part / whole).toFixed(3)} (${part} over ${whole})`

export const judge = (measure: Measure, now: Proportion, before: Proportion | undefined, max: number, baseMax: number | undefined): ReadonlyArray<Finding> => {
  const { title, part, whole, keep } = MEASURES[measure]
  const findings: Array<Finding> = []
  if (over(now, max) && (before === undefined || higher(now, before))) {
    const from = before === undefined ? "" : `, up from ${shown(before)}`
    findings.push({ message: `${part} are ${shown(now)} lines per line of ${whole}${from}, over the cap of ${max}. ${keep}` })
  }
  if (baseMax !== undefined && max > baseMax) findings.push({ message: `${title}: the cap went up from ${baseMax} to ${max}. Caps only go down.` })
  return findings
}

export const ratio: Check = {
  name: "ratio",
  title: "Proportions",
  run: ({ head, base, config, baseConfig }) => {
    const parsed = parseRule(config)
    if ("error" in parsed) return parsed
    const parsedBase = parseRule(baseConfig)
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` }
    const [rule, was] = [parsed.rule, parsedBase.rule]
    if (rule === undefined && was === undefined) return { error: "ratio needs a cap: tests, comments or both" }
    // What counts as a test, and what is left out, is read from the base, so a change cannot pass by renaming
    // what it measures.
    const counted: Rule = { ignore: was?.ignore ?? rule?.ignore ?? [], tests: was?.tests ?? rule?.tests }
    const now = weigh(head.lines(), counted)
    const before = base === undefined ? undefined : weigh(base.lines(), counted)
    const findings: Array<Finding> = []
    const rows = []
    for (const measure of ["tests", "comments"] as const) {
      const [max, baseMax] = [rule?.[measure]?.max, was?.[measure]?.max]
      if (max === undefined) {
        if (baseMax !== undefined) findings.push({ message: `${MEASURES[measure].title}: the cap (${baseMax}) was removed. Caps only go down.` })
        continue
      }
      findings.push(...judge(measure, now[measure], before?.[measure], max, baseMax))
      rows.push({ cells: [MEASURES[measure].title, shown(now[measure]), before === undefined ? "" : shown(before[measure]), String(max)] })
    }
    return { findings, table: { header: ["", "After this change", "Before", "Cap"], rows } }
  },
}
