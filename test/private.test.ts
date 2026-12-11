// Pure rule: what the public repo must refuse. A row that passes when it should fail is a leak.
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { findPrivate, parseNames, redact } from "../scripts/private.mjs"

// The samples are put together here because this file goes through the same check: written whole, they would fail it.
const email = ["someone", "gmail.com"].join("@")
const path = ["", "Users", "someone", "code"].join("/")
const link = ["https://linear", "app/team/issue/X-1"].join(".")

const names = parseNames("# private things\nowner/secret-app\nsecret-owner\nTKT-\n")

it.each([
  ["clean text", "uses: some-owner/tool@v1", []],
  ["a private repo of a public owner", "see owner/secret-app for details", ["x: a private name"]],
  ["a private owner, any case", "Secret-Owner made it", ["x: a private name"]],
  ["a longer public name that starts like a private one", "owner/secret-app-ci and secret-ownership", []],
  ["a repo of a private owner", "secret-owner/tool", ["x: a private name"]],
  ["a ticket key", "fixes TKT-12", ["x: a private name"]],
  ["a word that ends like a ticket prefix", "types-12 and @types/node", []],
  ["a versioned reference", "uses: some-owner/tool@v1.2.3 and pkg@1.2.3", []],
  ["a personal email", `mail me at ${email}`, ["x: an email address"]],
  ["the GitHub noreply emails", "1+someone@users.noreply.github.com and noreply@github.com", []],
  ["a local path", `open ${path}`, ["x: a local path"]],
  ["a Linear link", link, ["x: a Linear link"]],
])("%s", (_, text, expected) => {
  expect(findPrivate([{ where: "x", text }], names)).toEqual(expected)
})

// Pure rule: what the log may show of a path that holds a private name.
it("redact hides the private name in a path, in any case", () => {
  expect(redact("Secret-Owner/notes/TKT-7.txt", names)).toBe("***/notes/***7.txt")
})

// Edge integration with git: the two places private data hides from a reading of the final files, a file path
// and a line that a later commit removed. The log must point at them without printing the name.
it("reads paths and the lines each commit adds, and keeps the name out of the log", () => {
  const repo = mkdtempSync(join(tmpdir(), "private-"))
  try {
    const git = (...args: Array<string>) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8" })
    git("init", "-q", "-b", "main")
    writeFileSync(join(repo, "a.txt"), "clean\n")
    git("add", "-A")
    git("commit", "-q", "-m", "base")
    const base = git("rev-parse", "HEAD").trim()
    writeFileSync(join(repo, "scratch.txt"), "about northwind-internal\n")
    git("add", "-A")
    git("commit", "-q", "-m", "add")
    git("rm", "-q", "scratch.txt")
    writeFileSync(join(repo, "Northwind-Internal.txt"), "clean\n")
    git("add", "-A")
    git("commit", "-q", "-m", "remove")
    const run = spawnSync("node", ["scripts/nothing-private.mjs", repo], { encoding: "utf8", env: { ...process.env, PRIVATE_NAMES: "northwind-internal", BASE_SHA: base, PR_TEXT: "" } })
    expect(run.status).toBe(1)
    expect(run.stdout).toContain("***.txt: a private name")
    expect(run.stdout).toMatch(/commit [0-9a-f]{7}, an added line: a private name/)
    expect(run.stdout.toLowerCase()).not.toContain("northwind")
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})
