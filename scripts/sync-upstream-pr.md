Opened by the `Sync upstream` workflow, and updated by it while it is open. It holds only the updates the tests fail with; the workflow commits the others directly.

- Changes in the grammar snapshots under `extensions/vscode/tests`: a grammar fetched from upstream changed, and the snapshots here are already regenerated. Check what the change does to the highlighting.
- Changes in `scripts/upstream.json` under `adapted`: an upstream file that a file here was adapted from has a new commit. Port what applies to the file named in `adaptedIn`, and update the commit noted in that file's header to the one in `upstream.json`.
- Anything else: the regenerated data breaks a test.

Fixes can be pushed to this branch: once it has commits made by people, the workflow stops updating it.

Pull requests opened by a workflow do not start the test workflow: close and reopen this one to run it.
