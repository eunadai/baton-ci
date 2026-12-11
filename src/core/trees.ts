import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import type { AddedLine, Tree } from "./check.js"
import { parseAdded } from "./diff.js"

const git = (root: string, args: ReadonlyArray<string>): string =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 })

// `git grep -q` exits 1 when nothing matches.
const mentions = (root: string, where: ReadonlyArray<string>) => (identifier: string): boolean => {
  try {
    git(root, ["grep", "-q", "-w", "-F", "-e", identifier, ...where])
    return true
  } catch {
    return false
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
  }
}

// Where the change started: the commit it shares with the base, or the base itself when they share none.
export const startOf = (root: string, sha: string): string => {
  try {
    return git(root, ["merge-base", sha, "HEAD"]).trim()
  } catch {
    return sha
  }
}

// The prefixes are forced because a user's git config can change them.
export const addedSince = (root: string, sha: string): ReadonlyArray<AddedLine> =>
  parseAdded(git(root, ["-c", "core.quotePath=false", "diff", "--unified=0", "--no-color", "--no-ext-diff", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/", sha, "--"]))
