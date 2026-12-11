import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import type { Tree } from "./check.js"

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
  }
}

const git = (root: string, args: ReadonlyArray<string>): string =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 })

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
  }
}
