// What a public repo must never carry. The names of private things come from outside the repo (a CI secret),
// since listing them here would publish them; only generic patterns live in this file.

// The last label of an email's domain is letters, which leaves out "tool@v1.2.3" and "pkg@1.2.3".
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}(?![\w-])/g
const PUBLIC_EMAIL = /(@users\.noreply\.github\.com|^noreply@github\.com|@example\.(com|org))$/i

const GENERIC = [
  [EMAIL, (match) => !PUBLIC_EMAIL.test(match), "an email address"],
  [/\/(Users|home)\/[\w.-]+\//g, () => true, "a local path"],
  [/linear\.app\//gi, () => true, "a Linear link"],
]

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// A name matches as a whole token, so "owner/app" does not match "owner/app-ci". A name ending in "-" is a
// ticket prefix and matches only before a number.
const namePattern = (name, flags) =>
  new RegExp(`(?<![A-Za-z0-9_])${escape(name)}${name.endsWith("-") ? "(?=\\d)" : "(?![A-Za-z0-9_-])"}`, flags)

export const parseNames = (text) => text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"))

// For text that goes to the log, which is public too: a file path can itself hold a private name.
export const redact = (text, names) => names.reduce((shown, name) => shown.replace(namePattern(name, "gi"), "***"), text)

// Returns where each line breaks the rule and why, never the private name itself.
export const findPrivate = (lines, names) => {
  const patterns = names.map((name) => namePattern(name, "i"))
  const found = []
  for (const { where, text } of lines) {
    for (const [regex, keep, what] of GENERIC) if ([...text.matchAll(regex)].some(([match]) => keep(match))) found.push(`${where}: ${what}`)
    if (patterns.some((p) => p.test(text))) found.push(`${where}: a private name`)
  }
  return found
}
