// A line-based reading of source, with no parser: enough to tell code from comment on one added line.
// A string or a comment that spans lines is read as code on its inner lines.

export interface Language {
  readonly comment: "//" | "#"
  // Whether names in the code are identifiers. False where plain text is unquoted (YAML values, shell words).
  readonly identifiers: boolean
}

const SLASH: Language = { comment: "//", identifiers: true }
const HASH: Language = { comment: "#", identifiers: true }
const HASH_TEXT: Language = { comment: "#", identifiers: false }

const LANGUAGES: Readonly<Record<string, Language>> = {
  ...Object.fromEntries(["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "swift", "kt", "kts", "go", "rs", "java", "c", "h", "cpp", "cs"].map((ext) => [ext, SLASH])),
  ...Object.fromEntries(["py", "rb"].map((ext) => [ext, HASH])),
  ...Object.fromEntries(["sh", "bash", "zsh", "yml", "yaml", "toml"].map((ext) => [ext, HASH_TEXT])),
}

// Git pathspecs of the files whose names are identifiers.
export const IDENTIFIER_FILES: ReadonlyArray<string> = Object.entries(LANGUAGES).filter(([, language]) => language.identifiers).map(([ext]) => `*.${ext}`)

// Git pathspecs of the files of each comment style, and what a comment line looks like there, as a POSIX
// extended regular expression: a line that starts with a comment marker. It is a reading with no parser, so a
// line inside a block comment counts when it starts with "*", and a comment after code on the same line does not.
const styled = (comment: Language["comment"]) => Object.entries(LANGUAGES).filter(([, language]) => language.comment === comment).map(([ext]) => `:(icase)*.${ext}`)
export const COMMENT_LINES: ReadonlyArray<{ readonly pattern: string; readonly files: ReadonlyArray<string> }> = [
  { pattern: "^[[:space:]]*(//|/\\*|\\*)", files: styled("//") },
  { pattern: "^[[:space:]]*#", files: styled("#") },
]

export const languageOf = (path: string): Language | undefined => LANGUAGES[/\.([A-Za-z]+)$/.exec(path)?.[1]?.toLowerCase() ?? ""]

// The code comes back without the contents of its strings, so text in a string is never taken for a name.
export const splitLine = (text: string, language: Language): { readonly code: string; readonly comment: string } => {
  const block = language.comment === "//"
  const trimmed = text.trimStart()
  if (block && (trimmed.startsWith("*") || trimmed.startsWith("/*"))) return { code: "", comment: trimmed }
  let code = ""
  let comment = ""
  let quote = ""
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quote) {
      if (char === "\\") i++
      else if (char === quote) quote = ""
      continue
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char
      code += " "
      continue
    }
    // In shell, "$#" and "${#name}" are not comments: a "#" opens one only at the start or after a space.
    const opens = text.startsWith(language.comment, i) && (block || i === 0 || /\s/.test(text[i - 1]!))
    if (opens) return { code, comment: comment + text.slice(i + language.comment.length) }
    if (block && text.startsWith("/*", i)) {
      const end = text.indexOf("*/", i + 2)
      if (end < 0) return { code, comment: comment + text.slice(i + 2) }
      comment += `${text.slice(i + 2, end)} `
      i = end + 1
      continue
    }
    code += char
  }
  return { code, comment }
}
