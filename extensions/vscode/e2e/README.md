# E2E tests

These tests start a real VS Code with this extension and check only what a VS Code alone can show:

- the TypeScript extension, patched by this extension, reports diagnostics for a `.vue` file;
- the Vue language server starts and reports diagnostics;
- `vue.action.restartServer` restarts the server;
- in Restricted Mode the extension activates for `.vue` files and starts no server.

Language features (hover, completion, diagnostics of particular code, ...) are tested without an editor in `packages/language-server/tests` and `test-workspace`; do not add them here.

They run only in CI (`.github/workflows/e2e.yml`), when files under `extensions/vscode/` change. Each run launches VS Code twice: `trusted.js` with `--disable-workspace-trust`, `restricted.js` without it. Neither needs a dependency: they are plain JavaScript loaded by the VS Code extension host, with the helpers in `utils.js`. A development extension is never disabled by Restricted Mode, so whether the manifest keeps the extension enabled there (`capabilities.untrustedWorkspaces`) cannot be checked here.
