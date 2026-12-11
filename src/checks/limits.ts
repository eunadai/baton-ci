import type { Check, Finding, Tree } from "../core/check.js"

// A cap per path, in bytes or non-blank lines summed over a folder. Caps only go down: a change that raises or
// removes a cap of the base fails, so a piece can shrink but never grow back past what it reached.

const MEASURES = ["maxBytes", "maxLines"] as const
type Measure = (typeof MEASURES)[number]
export type Caps = Readonly<Record<string, Readonly<Partial<Record<Measure, number>>>>>
export type Size = Readonly<Record<Measure, number>>

const UNIT: Record<Measure, string> = { maxBytes: "bytes", maxLines: "lines" }

export const parseCaps = (value: unknown): { readonly caps: Caps } | { readonly error: string } => {
  if (value === undefined) return { caps: {} }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "limits must be an object of paths" }
  for (const [path, caps] of Object.entries(value)) {
    if (typeof caps !== "object" || caps === null || Array.isArray(caps)) return { error: `limits.${path} must be an object` }
    for (const [key, cap] of Object.entries(caps)) {
      if (!(MEASURES as ReadonlyArray<string>).includes(key)) return { error: `limits.${path}: unknown measure "${key}", use ${MEASURES.join(" or ")}` }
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

export const judge = (caps: Caps, sizes: ReadonlyMap<string, Size>, base: Caps): ReadonlyArray<Finding> => {
  const findings: Array<Finding> = []
  for (const [path, measures] of Object.entries(caps)) {
    const size = sizes.get(path)
    for (const m of MEASURES) {
      const cap = measures[m]
      if (cap !== undefined && size !== undefined && size[m] > cap)
        findings.push({ file: path, message: `${path}: ${size[m]} ${UNIT[m]}, over its cap of ${cap}. Take something out before adding.` })
    }
  }
  for (const [path, measures] of Object.entries(base)) {
    for (const m of MEASURES) {
      const from = measures[m]
      if (from === undefined) continue
      const to = caps[path]?.[m]
      if (to === undefined) findings.push({ message: `${path}: the ${UNIT[m]} cap (${from}) was removed. Caps only go down.` })
      else if (to > from) findings.push({ message: `${path}: the ${UNIT[m]} cap went up from ${from} to ${to}. Caps only go down.` })
    }
  }
  return findings
}

export const limits: Check = {
  name: "limits",
  title: "Size caps",
  run: ({ head, config, baseConfig }) => {
    const parsed = parseCaps(config)
    if ("error" in parsed) return parsed
    const parsedBase = parseCaps(baseConfig)
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` }
    const { caps } = parsed
    const sizes = new Map(Object.keys(caps).flatMap((path) => {
      const size = measure(head, path)
      return size ? [[path, size] as const] : []
    }))
    const rows = Object.entries(caps).flatMap(([path, measures]) =>
      Object.entries(measures).map(([m, cap]) => ({ cells: [path, String(sizes.get(path)?.[m as Measure] ?? "absent"), `${cap} ${UNIT[m as Measure]}`] })),
    )
    return { findings: judge(caps, sizes, parsedBase.caps), table: { header: ["Path", "Size", "Cap"], rows } }
  },
}
