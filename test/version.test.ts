// Pure rule: the next tag. A wrong one moves callers to a version they did not ask for.
import { expect, it } from "vitest"
import { nextVersion } from "../scripts/version.mjs"

it.each([
  [[], "patch", "v1.0.0"],
  [["v1.0.0"], "patch", "v1.0.1"],
  [["v1.0.0"], "minor", "v1.1.0"],
  [["v1.2.3"], "major", "v2.0.0"],
  [["v1", "v1.9.0", "v1.10.0", "v1.2.0"], "patch", "v1.10.1"],
  [["not-a-version", "v1.0.0-rc.1", "v1.0.0"], "minor", "v1.1.0"],
])("%j + %s = %s", (tags, bump, expected) => {
  expect(nextVersion(tags, bump)).toBe(expected)
})

it("refuses an unknown bump", () => {
  expect(() => nextVersion([], "huge")).toThrow("bump must be one of")
})
