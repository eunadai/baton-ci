// Tags look like v1.2.3. The next version bumps the highest tag; the first release is v1.0.0.
const BUMPS = ["major", "minor", "patch"]

export const nextVersion = (tags, bump) => {
  if (!BUMPS.includes(bump)) throw new Error(`bump must be one of: ${BUMPS.join(", ")}`)
  const versions = tags
    .map((tag) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag))
    .filter(Boolean)
    .map((match) => match.slice(1).map(Number))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  const last = versions.at(-1)
  if (!last) return "v1.0.0"
  const [major, minor, patch] = last
  if (bump === "major") return `v${major + 1}.0.0`
  if (bump === "minor") return `v${major}.${minor + 1}.0`
  return `v${major}.${minor}.${patch + 1}`
}
