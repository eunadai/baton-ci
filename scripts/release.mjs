// npm run release -- <major|minor|patch>: tags the next version on main. The release workflow does the rest.
import { execFileSync } from "node:child_process"
import { nextVersion } from "./version.mjs"

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim()
const stop = (message) => {
  console.error(message)
  process.exit(1)
}

// --force because the major tag moves on every release, and a plain fetch refuses to move a tag it has.
git("fetch", "--quiet", "--tags", "--force", "origin", "main")
if (git("rev-parse", "--abbrev-ref", "HEAD") !== "main") stop("Release from main.")
if (git("status", "--porcelain")) stop("The working tree has changes.")
if (git("rev-parse", "HEAD") !== git("rev-parse", "origin/main")) stop("main is not the same as origin/main.")

const tag = nextVersion(git("tag", "--list", "v*").split("\n"), process.argv[2])
git("tag", "-a", tag, "-m", tag)
git("push", "--quiet", "origin", tag)
console.log(`Tagged ${tag}. The release workflow checks it, publishes the release and moves ${tag.split(".")[0]}.`)
