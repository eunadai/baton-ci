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
    "src": { "maxLines": 800, "maxFileLines": 300 }
  }
}
```

## Checks

Use `checks: '["quality"]'` for limits, conventions and ratio together and `grouped: true` on security for one `scans` job.

Set `"linePolicy": "warn"` at the top level of `.github/checks.json` to report line counts and ratios as review warnings. Their thresholds can then change in either direction. Byte caps, config errors and conventions still block. The default (`"error"`) keeps all caps strict. Review changes to this setting with the owner.

- **`limits`**: a cap per path. `maxBytes` and `maxLines` are summed over a folder (non-blank lines), and `maxFileLines` is for each code file under the path, `.` being the whole repository. In strict mode a change fails when a path goes over its cap, or when it raises or removes a cap of its base: caps only go down. A file already over the cap for one file may stay as it is or shrink, and fails only when it grows, so a repository can adopt the cap before every file fits. A renamed file counts as a new one. Missing paths pass.
- **`conventions`**: reads only the lines a change adds.
  - A new identifier with a Portuguese word fails (`CartaoPagamento`). The words come from a short list of the ones common in code; words English shares (`data`, `total`, `base`) are left out, so English code never fails. A name the base's code already has passes: existing code is not renamed.
  - A comment that carries history fails: a date, a pull request or issue number, a commit, and the ticket prefixes and names the config lists.
  - It reads line by line, with no parser: text in strings is skipped, and the inner lines of a multi-line string or comment are read as code.
  - Config, taken from the base so a change cannot loosen its own rule: `extraWords`, `allowedWords`, `ticketPrefixes`, `names` and `ignore` (globs).

- **`ratio`**: two proportions over the whole repository as the change leaves it, both against the code lines of the logic (the code files that are not tests): the lines of the test files, and the comment lines of the logic. A rising ratio over its cap triggers a finding. On a first push, with nothing to compare with, the cap applies as it is.
  - It measures volume, in the tracked files of the repository itself: a file's kind is its path, and only code files count. A comment line is a line that starts with a comment marker, read with no parser: a comment after code on the same line is not one.
  - Config: `tests` (`files`, the globs of the test files, and `max`), `comments` (`max`) and `ignore` (globs left out of both, such as bundles and generated code). Either cap can be set alone. The base supplies test and ignore globs.

On a pull request the checks read the result of merging the change into its base, so what passes is what lands. Callers trigger on `pull_request` and `push`. A first push has no base, and the diff-based checks pass.

## Security

Two pinned tools with verified checksums.

```yaml
jobs:
  security:
    uses: eunadai/baton-ci/.github/workflows/security.yml@v1
```

- **`secrets`**: [gitleaks](https://github.com/gitleaks/gitleaks) on the commits of the change, merge commits included, with the secret redacted in the log. A false positive goes in the project's `.gitleaksignore`.
- **`dependencies`**: [OSV-Scanner](https://github.com/google/osv-scanner) on the lockfiles. Any known vulnerability fails, old or new, so an advisory published today fails the next run. One that cannot be fixed yet goes in the project's `osv-scanner.toml`, with a reason and an expiry date. A lockfile that cannot be read fails.

An exception lives in the change that needs it, so a change can add its own. The workflow puts a warning on any change that adds or edits one; approving that change is a person's call, not the scanner's.

## Project scripts

A third reusable workflow runs the project's own npm scripts (typecheck, lint, tests), one job each, after `npm ci`. The project needs a `.node-version` and an npm lockfile at its root, and a script that does not exist fails. A test protects a change only when this runs it.

```yaml
jobs:
  tests:
    uses: eunadai/baton-ci/.github/workflows/tests.yml@v1
    with:
      scripts: '["typecheck", "test"]'
```

A fourth does the same for a Python project managed by uv, in `directory` (the root by default): `uv sync --locked`, which installs the default groups, then each command, one job each. A command is a program and its arguments, split on spaces with no shell: quotes are not read. Pin uv with `required-version` and Python with `.python-version`. `cache: true` keeps downloads between runs.

```yaml
  python:
    uses: eunadai/baton-ci/.github/workflows/tests-python.yml@v1
    with:
      commands: '["ruff check .", "pytest"]'
```

## Architecture

- **A check is a pure function.** It gets two trees (the head and the base), the lines the change adds and its section of the config, and returns findings. It never reads the disk, git or the environment, so a table test covers it whole. `src/core/check.ts` holds the contract.
- **`src/core/trees.ts`** is the only core file that touches the disk and git: the working tree, a commit read through git (so the base needs no second checkout) and the diff between them.
- **`src/core/diff.ts`, `source.ts` and `glob.ts`** are pure helpers every check shares: the added lines of a diff, code and comment on a line, and path globs.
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
