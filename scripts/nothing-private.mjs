// node scripts/nothing-private.mjs [repo]: fails when the repo would publish something private.
// Names come from PRIVATE_NAMES (a CI secret, one per line) or, locally, from ~/.baton/private-names.txt.
// Without either (a pull request from a fork gets no secrets) only the generic patterns are checked.
import { execFileSync } from "node:child_process"
import { existsSync, lstatSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { findPrivate, parseNames, redact } from "./private.mjs"

const root = process.argv[2] ?? "."
const local = join(homedir(), ".baton", "private-names.txt")
const raw = process.env.PRIVATE_NAMES || (existsSync(local) ? readFileSync(local, "utf8") : "")
if (!raw) console.log("::warning title=Nothing private::No list of private names here: only emails, local paths and tracker links were checked.")
const names = parseNames(raw)

const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })
const lines = []

// Every tracked file: its path and its text.
for (const file of git("ls-files", "-z").split("\0").filter(Boolean)) {
  const shown = redact(file, names)
  lines.push({ where: shown, text: file })
  if (!lstatSync(join(root, file)).isFile()) continue
  const bytes = readFileSync(join(root, file))
  if (bytes.includes(0)) continue
  bytes.toString("utf8").split("\n").forEach((text, i) => lines.push({ where: `${shown}:${i + 1}`, text }))
}

// Every commit of the change: who wrote it, its message and what it adds. A line added in one commit and
// removed in the next is gone from the files but stays in the public history.
const base = process.env.BASE_SHA ?? ""
const range = base && !/^0+$/.test(base) ? `${base}..HEAD` : "HEAD"
for (const sha of git("rev-list", range).split("\n").filter(Boolean)) {
  const where = `commit ${sha.slice(0, 7)}`
  for (const text of git("log", "-1", "--format=%an <%ae>%n%cn <%ce>%n%B", sha).split("\n")) lines.push({ where, text })
  for (const text of git("show", "--format=", "--unified=0", "--no-color", "--no-ext-diff", sha).split("\n")) {
    if (text.startsWith("+")) lines.push({ where: `${where}, an added line`, text: text.slice(1) })
  }
}

// The PR's own title and body are public too.
for (const text of (process.env.PR_TEXT ?? "").split("\n")) lines.push({ where: "pull request text", text })

const found = [...new Set(findPrivate(lines, names))]
for (const f of found) console.log(`::error title=Nothing private::${f}`)
console.log(found.length ? `${found.length} private item(s) found.` : "Nothing private.")
process.exitCode = found.length ? 1 : 0
