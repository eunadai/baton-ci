export const CONFIG_PATH = ".github/checks.json"

// One file for every check, one section per check name. A missing file or section is an empty config.
export const sectionOf = (raw: string | undefined, name: string): unknown | { readonly error: string } => {
  if (raw === undefined) return undefined
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { error: `${CONFIG_PATH} is not valid JSON` }
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: `${CONFIG_PATH} must be an object of check sections` }
  return (value as Record<string, unknown>)[name]
}

export const isError = (value: unknown): value is { readonly error: string } =>
  typeof value === "object" && value !== null && "error" in value && typeof (value as { error: unknown }).error === "string"
