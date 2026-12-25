# Scheduled checks

For checks too slow for a pull request. The slow job runs only when something changed since its last green run, and a failure opens one issue: it gets a comment while the job keeps failing and closes when it passes again.

```yaml
on:
  schedule:
    - cron: '0 6 * * 1,3,5'
  workflow_dispatch:
permissions:
  contents: read
jobs:
  changes:
    permissions: { contents: read, actions: read }
    uses: eunadai/baton-ci/.github/workflows/changes-since-green.yml@v1
    with:
      ignore: '["^docs/", "\\.md$"]'
  slow:
    needs: changes
    if: needs.changes.outputs.changed == 'true'
    # The project's own job.
  notice:
    needs: [changes, slow]
    if: always()
    permissions: { contents: read, issues: write }
    uses: eunadai/baton-ci/.github/workflows/failure-issue.yml@v1
    with:
      result: ${{ needs.slow.result }}
      base: ${{ needs.changes.outputs.base }}
```

- `ignore` lists the paths that do not count as a change, as extended regular expressions. A run started by hand always runs.
- The issue is found by the name of the calling workflow file, so each workflow keeps its own.
