import type { AddedLine } from "./check.js"

// Reads `git diff --unified=0` with the a/ and b/ prefixes. Git ends a path that has a space with a tab. Lines are counted by the hunk header, so an added
// line whose own text starts with "++" or "@@" is not taken for a header.
export const parseAdded = (diff: string): ReadonlyArray<AddedLine> => {
  const added: Array<AddedLine> = []
  let file: string | undefined
  let line = 0
  let oldLeft = 0
  let newLeft = 0
  for (const text of diff.split("\n")) {
    if (oldLeft > 0 || newLeft > 0) {
      if (text.startsWith("+")) {
        if (file !== undefined) added.push({ file, line, text: text.slice(1) })
        line++
        newLeft--
      } else if (text.startsWith("-")) oldLeft--
      continue
    }
    if (text.startsWith("+++ ")) {
      file = text === "+++ /dev/null" ? undefined : text.slice(4).replace(/\t$/, "").replace(/^"?b\//, "").replace(/"$/, "")
      continue
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text)
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1)
      line = Number(hunk[2])
      newLeft = Number(hunk[3] ?? 1)
    }
  }
  return added
}

// `git grep -c -z` prints "path\0count" per file, and "commit:path\0count" when it reads a commit.
export const parseCounts = (output: string, prefix = ""): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>()
  for (const record of output.split("\n")) {
    const [name, count] = record.split("\0")
    if (name !== undefined && count !== undefined && name.startsWith(prefix)) counts.set(name.slice(prefix.length), Number(count))
  }
  return counts
}
