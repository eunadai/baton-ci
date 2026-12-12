import { appendFileSync } from "node:fs"
import { CHECKS } from "./checks/index.js"
import type { Context, Finding, Result, Tree } from "./core/check.js"
import { CONFIG_PATH, isError, sectionOf } from "./core/config.js"
import { addedSince, commitTree, workingTree } from "./core/trees.js"

// The only file that reads the process: arguments, environment, exit code. Run from the checked-out project root.
const env = process.env
const name = process.argv[2] ?? ""
const check = CHECKS.find((c) => c.name === name)

const escape = (text: string): string => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")
const annotate = (title: string, f: Finding): string =>
  `::${f.warning ? "warning" : "error"} ${[f.file && `file=${escape(f.file)}`, f.line && `line=${f.line}`, `title=${escape(title)}`].filter(Boolean).join(",")}::${escape(f.message)}`

const fail = (title: string, message: string): never => {
  console.log(`::error title=${escape(title)}::${escape(message)}`)
  process.exit(1)
}

if (!check) fail("baton-ci", `unknown check "${name}"; use one of: ${CHECKS.map((c) => c.name).join(", ")}`)
const { title, run } = check!

const head = workingTree(".")
// A first push has no "before" commit: GitHub sends zeros.
const sha = env.BASE_SHA ?? ""
let base: Tree | undefined
if (sha !== "" && !/^0+$/.test(sha)) {
  try {
    base = commitTree(".", sha)
  } catch {
    fail(title, `the base commit ${sha} is not in the checkout; check out with fetch-depth: 0`)
  }
}

const raw = head.read(CONFIG_PATH)
const config = sectionOf(raw, name)
if (isError(config)) fail(title, config.error)
const baseConfig = base ? sectionOf(base.read(CONFIG_PATH), name) : undefined
if (isError(baseConfig)) fail(title, `base ${baseConfig.error}`)

const policy = sectionOf(raw, "linePolicy")
if (policy !== undefined && policy !== "warn" && policy !== "error") fail(title, 'linePolicy must be "warn" or "error"')
const context: Context = { warnOnLines: policy === "warn", head, base, added: () => (base ? addedSince(".", sha) : []), config, baseConfig }
const result = run(context)
if ("error" in result) fail(title, result.error)
const { findings, table } = result as Result

for (const f of findings) console.log(annotate(title, f))
const lines = [`## ${title}`, ""]
if (table) lines.push(`| ${table.header.join(" | ")} |`, `|${table.header.map(() => "---").join("|")}|`, ...table.rows.map((r) => `| ${r.cells.join(" | ")} |`), "")
lines.push(findings.length ? findings.map((f) => `- ${f.warning ? "**Review:** " : ""}${f.message}`).join("\n") : "Nothing to fix.", "")
const summary = lines.join("\n")
console.log(summary)
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary)
process.exitCode = findings.some((f) => !f.warning) ? 1 : 0
