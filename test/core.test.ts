import { describe, expect, it } from "vitest"
import { parseAdded, parseCounts } from "../src/core/diff.js"
import { matcher } from "../src/core/glob.js"
import { languageOf, splitLine } from "../src/core/source.js"

// Contract with git: if the reading of its output drifts, every diff-based check judges the wrong lines.
it("parseAdded gives each added line its file and line number", () => {
  const diff = [
    "diff --git a/src/a.ts b/src/a.ts",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -3 +3,2 @@ export const a = 1",
    "-old",
    "+new",
    "+++ looks like a header",
    "@@ -9,0 +11 @@",
    "+@@ looks like a hunk",
    "\\ No newline at end of file",
    "diff --git a/gone.ts b/gone.ts",
    "--- a/gone.ts",
    "+++ /dev/null",
    "@@ -1,2 +0,0 @@",
    "-x",
    "-y",
    "diff --git a/new file.py b/new file.py",
    "--- /dev/null",
    "+++ b/new file.py\t",
    "@@ -0,0 +1 @@",
    "+first",
    "Binary files a/i.png and b/i.png differ",
  ].join("\n")
  expect(parseAdded(diff)).toEqual([
    { file: "src/a.ts", line: 3, text: "new" },
    { file: "src/a.ts", line: 4, text: "++ looks like a header" },
    { file: "src/a.ts", line: 11, text: "@@ looks like a hunk" },
    { file: "new file.py", line: 1, text: "first" },
  ])
})

// Pure rule: where code ends and comment starts on one line. A wrong split reads a string as a name, or a
// comment as code.
it("parseCounts reads the lines of each file, in the working tree and in a commit", () => {
  expect([...parseCounts("src/a.ts\x0012\nb c.md\x003\n")]).toEqual([["src/a.ts", 12], ["b c.md", 3]])
  expect([...parseCounts("abc:src/a:b.ts\x007\n", "abc:")]).toEqual([["src/a:b.ts", 7]])
  expect([...parseCounts("a.ts\x005\nz\na.ts\x009\n")]).toEqual([["a.ts", 5], ["z\na.ts", 9]])
})

describe("splitLine", () => {
  it.each([
    ["a.ts", "const a = 1 // note", "const a = 1 ", " note"],
    ["a.ts", 'fetch("http://x.test//y") // go', "fetch( ) ", " go"],
    ["a.ts", "const a = '// not a comment'", "const a =  ", ""],
    ["a.ts", 'say("it\\"s // here")', "say( )", ""],
    ["a.ts", "a /* why */ + b", "a  + b", " why  "],
    ["a.ts", "   * part of a block", "", "* part of a block"],
    ["a.py", "total = 1  # note", "total = 1  ", " note"],
    ["a.py", 'color = "#123456"', "color =  ", ""],
    ["a.sh", 'echo "$#" ${#items}', "echo   ${#items}", ""],
  ])("%s: %s", (file, text, code, comment) => {
    expect(splitLine(text, languageOf(file)!)).toEqual({ code, comment })
  })
})

// Pure rule: which paths a config's globs cover.
it.each([
  ["dist/**", "dist/a/b.mjs", true],
  ["dist/**", "src/dist/a.mjs", false],
  ["**/*.gen.ts", "a.gen.ts", true],
  ["**/*.gen.ts", "src/x/a.gen.ts", true],
  ["src/*.ts", "src/x/a.ts", false],
  ["src/a.ts", "src/a.tsx", false],
])("glob %s on %s", (glob, path, expected) => {
  expect(matcher([glob])(path)).toBe(expected)
})
