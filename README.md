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

## Versions

Releases are tags `vX.Y.Z`. Callers use the major tag (`@v1`), which follows every release of its major version, so a fix reaches them without a change on their side.

- **patch:** a fix; **minor:** a new check or a new optional config key; **major:** anything that makes an existing caller fail, such as a renamed input or a stricter default. A major release gets a new tag (`v2`) and never moves the old one.
- To release, from an up-to-date `main`: `npm run release -- <major|minor|patch>`. The `release` workflow checks that the tag is on `main`, runs the checks, publishes a GitHub Release with the notes from the merged PRs and moves the major tag when the release is the newest of its major version.

## Nothing private

This repo is public and generic, and a push publishes, PR branches included. So the check that prevents runs before the push: after cloning, run `git config core.hooksPath .githooks` once, and keep the list of private names in `~/.baton/private-names.txt`, one per line.

The guard fails when a file path, a file, a commit of the change (author, message and every line it adds) or the PR text carries an email address (other than GitHub's noreply ones), a local path, a Linear link or a private name. The log says where, never which name. The `private` workflow runs the same guard in CI as a second net, with the names in the `PRIVATE_NAMES` secret; a pull request from a fork gets no secrets, so there only the generic patterns are checked.

## Develop

```sh
npm ci
npm run typecheck
npm test
npm run check:dist
```
