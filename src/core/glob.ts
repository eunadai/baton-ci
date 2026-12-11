const escape = (text: string): string => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&")

// `*` stays inside a folder, `**` crosses folders, and a leading `**/` also matches the root.
export const matcher = (globs: ReadonlyArray<string>): ((path: string) => boolean) => {
  const patterns = globs.map((glob) => {
    const body = glob
      .split("**/")
      .map((part) => part.split("**").map((piece) => piece.split("*").map(escape).join("[^/]*")).join(".*"))
      .join("(?:.*/)?")
    return new RegExp(`^${body}$`, "s")
  })
  return (path) => patterns.some((pattern) => pattern.test(path))
}
