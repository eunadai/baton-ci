import type { AddedLine, Check, Finding } from "../core/check.js"
import { matcher } from "../core/glob.js"
import { commentBlocks, languageOf, splitLine } from "../core/source.js"
import { normalize, portugueseWord } from "./portuguese.js"

// Read only on the lines a change adds: new identifiers are in English, and a comment is short and carries no
// history (history belongs in the commit and the PR).

const KEYS = ["extraWords", "allowedWords", "ticketPrefixes", "names", "ignore"] as const
export type Config = Readonly<Partial<Record<(typeof KEYS)[number], ReadonlyArray<string>>>> & { readonly maxCommentLines?: number }

export const parseConfig = (value: unknown): { readonly config: Config } | { readonly error: string } => {
  if (value === undefined) return { config: {} }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "conventions must be an object" }
  for (const [key, list] of Object.entries(value)) {
    if (key === "maxCommentLines") {
      if (!Number.isInteger(list) || list < 1) return { error: "conventions.maxCommentLines must be a whole number, one or more" }
      continue
    }
    if (!(KEYS as ReadonlyArray<string>).includes(key)) return { error: `conventions: unknown key "${key}", use ${KEYS.join(", ")}, maxCommentLines` }
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string" || item === "")) return { error: `conventions.${key} must be a list of words` }
    if (key === "ticketPrefixes" && list.some((item) => !/^[A-Za-z][A-Za-z0-9]*$/.test(item))) return { error: "conventions.ticketPrefixes take letters and digits only" }
  }
  return { config: value as Config }
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const anyOf = (items: ReadonlyArray<string>): string => items.map(escape).join("|")

const historyRules = (config: Config): ReadonlyArray<readonly [string, RegExp]> => [
  ["a date", /\b20\d{2}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/(?:20)?\d{2}\b/],
  ["a pull request or issue number", /\b(?:PR|MR|pull request|issue)\s*#?\d+\b|\(#\d+\)|[\w.-]+\/[\w.-]+#\d+\b/i],
  ["a commit", /\bcommit\s+[0-9a-f]{7,40}\b/i],
  ...(config.ticketPrefixes?.length ? [["a ticket", new RegExp(`\\b(?:${anyOf(config.ticketPrefixes)})-\\d+\\b`, "i")] as const] : []),
  ...(config.names?.length ? [["a name", new RegExp(`(?<![\\p{L}\\p{N}_@/.-])(?:${anyOf(config.names)})(?![\\p{L}\\p{N}_/-]|\\.\\w)`, "iu")] as const] : []),
]

const LICENCE = /\b(?:copyright|licen[cs]ed?|SPDX-License-Identifier)\b/i

// A block is judged whole when the change adds any of its lines. A licence at the top of a file keeps its text.
export const judgeBlocks = (file: string, text: string, added: ReadonlySet<number>, max: number): ReadonlyArray<Finding> => {
  const language = languageOf(file)
  if (!language?.identifiers) return []
  return commentBlocks(text, language)
    .filter(({ line, lines, size }) => size > max && lines.some((_, i) => added.has(line + i)) && !(line <= 2 && LICENCE.test(lines.join(" "))))
    .map(({ line, size }) => ({ file, line, message: `A comment has ${size} lines, over the ${max} allowed. Keep the why the code cannot show, or let the code say it.` }))
}

const IDENTIFIER = /[\p{L}_$][\p{L}\p{N}_$]*/gu

// `known` says whether the base already has an identifier: code that exists is not renamed, only new names count.
export const judge = (lines: ReadonlyArray<AddedLine>, config: Config, known: (identifier: string) => boolean): ReadonlyArray<Finding> => {
  const ignored = matcher(config.ignore ?? [])
  const extra = new Set((config.extraWords ?? []).map(normalize))
  const allowed = new Set((config.allowedWords ?? []).map(normalize))
  const rules = historyRules(config)
  const seen = new Set<string>()
  const findings: Array<Finding> = []
  for (const { file, line, text } of lines) {
    const language = languageOf(file)
    if (!language || ignored(file)) continue
    const { code, comment } = splitLine(text, language)
    for (const [what, pattern] of rules) {
      const match = pattern.exec(comment)
      if (match) findings.push({ file, line, message: `A comment carries ${what} ("${match[0]}"). History belongs in the commit and the PR.` })
    }
    if (!language.identifiers) continue
    for (const identifier of code.match(IDENTIFIER) ?? []) {
      if (seen.has(identifier)) continue
      seen.add(identifier)
      const word = portugueseWord(identifier, extra, allowed)
      if (word && !known(identifier)) findings.push({ file, line, message: `"${identifier}" has the Portuguese word "${word}". New identifiers are in English.` })
    }
  }
  return findings
}

export const conventions: Check = {
  name: "conventions",
  title: "Conventions",
  // The config comes from the base, so a change cannot loosen the rule it is judged by. The head's is still
  // checked: an invalid one that got in would fail every later change, the one that fixes it included.
  run: ({ head: tree, base, added, config, baseConfig }) => {
    const head = parseConfig(config)
    if ("error" in head) return head
    const parsed = base ? parseConfig(baseConfig) : head
    if ("error" in parsed) return { error: `base config: ${parsed.error}` }
    const lines = added()
    const findings = judge(lines, parsed.config, (identifier) => base?.mentions(identifier) ?? false)
    const max = parsed.config.maxCommentLines
    if (max === undefined) return { findings }
    const ignored = matcher(parsed.config.ignore ?? [])
    const byFile = Map.groupBy(lines, ({ file }) => file)
    const blocks = [...byFile].flatMap(([file, own]) => (ignored(file) ? [] : judgeBlocks(file, tree.read(file) ?? "", new Set(own.map(({ line }) => line)), max)))
    return { findings: [...findings, ...blocks] }
  },
}
