# baton-ci

Checks for the baton flow, as reusable GitHub Actions. Public and generic: nothing here names a project.

## Use

`.github/workflows/checks.yml` in the project:

```yaml
name: checks
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  checks:
    uses: eunadai/baton-ci/.github/workflows/checks.yml@v1
    with:
      checks: '["limits"]'
```

`.github/checks.json`, one section per check:

```json
{
  "limits": {
    "WORKFLOW.md": { "maxBytes": 8192 },
    "src": { "maxLines": 800 }
  }
}
```

## Checks

- **`limits`**: a cap per path, in bytes or non-blank lines summed over a folder. A change fails when a path goes over its cap, or when it raises or removes a cap the base had: caps only go down. A path that does not exist yet passes.

Next: `conventions` (English identifiers, comments without tickets or dates), `security` (vulnerable dependencies, secrets in the diff) and `tests` (the project's own typecheck, lint and tests).

## Architecture

- **A check is a pure function.** It gets two trees (the head and the base) and its section of the config, and returns findings. It never reads the disk, git or the environment, so a table test covers it whole. `src/core/check.ts` holds the contract.
- **`src/core/trees.ts`** gives the two trees: the working tree, and a commit read through git, so the base needs no second checkout.
- **`src/core/config.ts`** reads `.github/checks.json`. One file for every check.
- **`src/cli.ts`** is the only file that touches the process: it picks the check, builds the trees, prints the annotations and the run summary, and sets the exit code.
- **`src/checks/<name>.ts`** is one check. Adding a check is one file there, one line in `src/checks/index.ts` and its table test.
- **`dist/cli.mjs`** is one committed bundle. Callers run it without installing anything; CI fails when it is stale.

## Tests

A test stays only if its failure means a bug. Here that is the pure rules, as tables (one row per case), and the config contract callers rely on. No test per file, per screen or per implementation detail.

## Develop

```sh
npm ci
npm run typecheck
npm test
npm run check:dist
```
