import type { Check } from "../core/check.js"
import { conventions } from "./conventions.js"
import { limits } from "./limits.js"
import { ratio } from "./ratio.js"

export const CHECKS: ReadonlyArray<Check> = [limits, conventions, ratio]
