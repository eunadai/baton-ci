import { posix } from "node:path"
import type { Check, Finding, Lines, Tree } from "../core/check.js"
import { languageOf } from "../core/source.js"

// A cap per path: on its bytes or non-blank lines, summed over a folder, or on the lines of each code file under
// it. Byte caps stay strict even when line counts are advisory, and an advisory folder cap speaks only when the change
// makes the folder grow.

const SUMS = ["maxBytes", "maxLines"] as const
const MEASURES = [...SUMS, "maxFileLines"] as const
type Sum = (typeof SUMS)[number]
type Measure = (typeof MEASURES)[number]
export type Caps = Readonly<Record<string, Readonly<Partial<Record<Measure, number>>>>>
export type Size = Readonly<Record<Sum, number>>
export type Files = ReadonlyMap<string, number>

const UNIT: Record<Measure, string> = { maxBytes: "bytes", maxLines: "lines", maxFileLines: "lines in one file" }

export const parseCaps = (value: unknown): { readonly caps: Caps } | { readonly error: string } => {
  if (value === undefined) return { caps: {} }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "limits must be an object of paths" }
  for (const [path, caps] of Object.entries(value)) {
    if (typeof caps !== "object" || caps === null || Array.isArray(caps)) return { error: `limits.${path} must be an object` }
    for (const [key, cap] of Object.entries(caps)) {
      if (!(MEASURES as ReadonlyArray<string>).includes(key)) return { error: `limits.${path}: unknown measure "${key}", use ${MEASURES.join(", ")}` }
      if (!Number.isInteger(cap) || (cap as number) <= 0) return { error: `limits.${path}.${key} must be a positive integer` }
    }
  }
  return { caps: value as Caps }
}

export const sizeOf = (contents: ReadonlyArray<string>): Size => ({
  maxBytes: contents.reduce((sum, text) => sum + Buffer.byteLength(text), 0),
  maxLines: contents.reduce((sum, text) => sum + text.split("\n").filter((line) => line.trim() !== "").length, 0),
})

const measure = (tree: Tree, path: string): Size | undefined => {
  const files = tree.files(path)
  return files.length ? sizeOf(files.map((file) => tree.read(file) ?? "")) : undefined
}

// "." is the whole repository.
const under = (lines: ReadonlyMap<string, Lines>, path: string): Files => {
  const at = posix.normalize(path).replace(/\/+$/, "") || "."
  return new Map([...lines].flatMap(([file, { all }]) => (at === "." || file === at || file.startsWith(`${at}/`) ? [[file, all] as const] : [])))
}
// Only code has a cap per file: a lockfile is long without being hard to read.
export const codeUnder = (lines: ReadonlyMap<string, Lines>, path: string): Files => new Map([...under(lines, path)].filter(([file]) => languageOf(file)?.identifiers === true))

// Only a new file or one that grew fails, so a repository can adopt a cap before every file fits.
export const judgeFiles = (cap: number, now: Files, before: Files | undefined, warn = false): ReadonlyArray<Finding> =>
  [...now].flatMap(([file, lines]) => {
    const was = before?.get(file)
    if (lines <= cap || (was !== undefined && lines <= was)) return []
    const from = was === undefined ? "" : `, up from ${was}`
    const message = `${file}: ${lines} lines${from}, over the cap of ${cap} for one file.`
    return [{ file, warning: warn, message: warn ? message : `${message} Split it by what it does, or take something out.` }]
  })

export const judge = (caps: Caps, sizes: ReadonlyMap<string, Size>, base: Caps, warn = false, before?: Files): ReadonlyArray<Finding> => {
  const findings: Array<Finding> = []
  for (const [path, measures] of Object.entries(caps)) {
    const size = sizes.get(path)
    for (const m of SUMS) {
      const cap = measures[m]
      if (cap !== undefined && size !== undefined && size[m] > cap) {
        const warning = warn && m === "maxLines"
        const was = warning ? before?.get(path) : undefined
        if (was !== undefined && size[m] <= was) continue
        const from = was === undefined ? "" : `, up from ${was}`
        const message = `${path}: ${size[m]} ${UNIT[m]}${from}, over its cap of ${cap}.`
        findings.push({ file: path, warning, message: warning ? message : `${message} Take something out before adding.` })
      }
    }
  }
  for (const [path, measures] of Object.entries(base)) {
    for (const m of MEASURES) {
      const from = measures[m]
      if (from === undefined || (warn && m !== "maxBytes")) continue
      const to = caps[path]?.[m]
      if (to === undefined) findings.push({ message: `${path}: the cap on ${UNIT[m]} (${from}) was removed. Caps only go down.` })
      else if (to > from) findings.push({ message: `${path}: the cap on ${UNIT[m]} went up from ${from} to ${to}. Caps only go down.` })
    }
  }
  return findings
}

export const limits: Check = {
  name: "limits",
  title: "Size caps",
  run: ({ head, base, config, baseConfig, warnOnLines }) => {
    const parsed = parseCaps(config)
    if ("error" in parsed) return parsed
    const parsedBase = parseCaps(baseConfig)
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` }
    const { caps } = parsed
    const counted = Object.values(caps).some((measures) => measures.maxFileLines !== undefined || (warnOnLines && measures.maxLines !== undefined))
    const [nowLines, beforeLines] = counted ? [head.lines(), base?.lines()] : [new Map<string, Lines>(), undefined]
    const tracked = (lines: ReadonlyMap<string, Lines>, path: string) => [...under(lines, path).values()].reduce((sum, all) => sum + all, 0)
    const sizes = new Map(Object.entries(caps).flatMap(([path, measures]) => {
      const size = SUMS.some((m) => measures[m] !== undefined) ? measure(head, path) : undefined
      // What is compared with the base is counted the same way on both sides: the tracked files.
      return size ? [[path, warnOnLines && measures.maxLines !== undefined ? { ...size, maxLines: tracked(nowLines, path) } : size] as const] : []
    }))
    const before = beforeLines && new Map(Object.keys(caps).map((path) => [path, tracked(beforeLines, path)]))
    const findings = [...judge(caps, sizes, parsedBase.caps, warnOnLines, before)]
    const rows = []
    for (const [path, measures] of Object.entries(caps)) {
      for (const m of SUMS) if (measures[m] !== undefined) rows.push({ cells: [path, String(sizes.get(path)?.[m] ?? "absent"), `${measures[m]} ${UNIT[m]}`] })
      const cap = measures.maxFileLines
      if (cap === undefined) continue
      const now = codeUnder(nowLines, path)
      findings.push(...judgeFiles(cap, now, beforeLines === undefined ? undefined : codeUnder(beforeLines, path), warnOnLines))
      const largest = [...now].sort((a, b) => b[1] - a[1])[0]
      rows.push({ cells: [path, largest === undefined ? "no code" : `${largest[1]} in ${largest[0]}`, `${cap} ${UNIT.maxFileLines}`] })
    }
    return { findings, table: { header: ["Path", "Size", "Cap"], rows } }
  },
}
