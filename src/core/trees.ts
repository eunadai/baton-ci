import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import type { AddedLine, Tree } from "./check.js"
import { parseAdded, parseCounts } from "./diff.js"
import { IDENTIFIER_FILES } from "./source.js"

const git = (root: string, args: ReadonlyArray<string>): string =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 })

// Only in code: a mention in a document does not make a name an existing identifier. `git grep -q` exits 1 when
// nothing matches.
const mentions = (root: string, where: ReadonlyArray<string>) => (identifier: string): boolean => {
  try {
    git(root, ["grep", "-q", "-w", "-F", "-e", identifier, ...where, "--", ...IDENTIFIER_FILES])
    return true
  } catch {
    return false
  }
}

// One git call for the whole tree, over tracked text files only. `git grep` exits 1 when nothing matches.
const lines = (root: string, sha?: string) => (): ReadonlyMap<string, number> => {
  try {
    return parseCounts(git(root, ["grep", "-c", "-I", "-z", "-e", "[^[:space:]]", ...(sha === undefined ? [] : [sha]), "--"]), sha === undefined ? "" : `${sha}:`)
  } catch {
    return new Map()
  }
}

export const workingTree = (root: string): Tree => {
  const files = (path: string): ReadonlyArray<string> => {
    const full = join(root, path)
    if (!existsSync(full)) return []
    return statSync(full).isDirectory() ? readdirSync(full).flatMap((name) => files(join(path, name))) : [path]
  }
  return {
    read: (path) => {
      const full = join(root, path)
      return existsSync(full) && statSync(full).isFile() ? readFileSync(full, "utf8") : undefined
    },
    files,
    mentions: mentions(root, []),
    lines: lines(root),
  }
}

// A commit read through git, so the base needs no second checkout.
export const commitTree = (root: string, sha: string): Tree => {
  git(root, ["cat-file", "-e", `${sha}^{commit}`])
  return {
    read: (path) => {
      try {
        return git(root, ["show", `${sha}:${path}`])
      } catch {
        return undefined
      }
    },
    files: (path) => git(root, ["ls-tree", "-r", "--name-only", sha, "--", path]).split("\n").filter(Boolean),
    mentions: mentions(root, [sha]),
    lines: lines(root, sha),
  }
}

// The prefixes are forced because a user's git config can change them.
export const addedSince = (root: string, sha: string): ReadonlyArray<AddedLine> =>
  parseAdded(git(root, ["-c", "core.quotePath=false", "diff", "--unified=0", "--no-color", "--no-ext-diff", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/", sha, "--"]))
