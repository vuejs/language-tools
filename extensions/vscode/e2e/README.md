# E2E tests

These tests start a real VS Code with this extension and check only what a VS Code alone can show:

- the TypeScript extension, patched by this extension, reports diagnostics for a `.vue` file;
- the TypeScript of VS Code has the changes of `src/patch-tsserver.ts`: a test finds a component in the project that it references;
- the syntax server of the TypeScript extension answers an outline and the folding;
- the Vue language server starts and reports diagnostics;
- a request the editor sends gets an answer on each route: hover and definition from tsserver, hover and completion from the Vue language server (that an answer comes back, not what it says);
- `vue.action.restartServer` restarts the server;
- the language client answers the server's requests for `typescript.*` settings with VS Code's unified `js/ts.*` settings where the user set them (formatting `format.vue` under each combination of `typescript.format.semicolons` and `js/ts.format.semicolons`);
- in Restricted Mode the extension activates for `.vue` files and starts no server.
- with a TypeScript file open at startup, this extension still activates before the TypeScript extension and both servers report.

What a language feature answers (the hover text, the completion list, the diagnostics of particular code, ...) is tested without an editor in `packages/language-server/tests` and `test-workspace`; do not add them here.

They run only in CI (`.github/workflows/e2e.yml`), when files under `extensions/vscode/` change. Each run launches VS Code three times: `trusted.js` and `typescript-open.js` (which also opens `other.ts`) with `--disable-workspace-trust`, `restricted.js` without it. None needs a dependency: they are plain JavaScript loaded by the VS Code extension host, with the helpers in `utils.js`. A development extension is never disabled by Restricted Mode, so whether the manifest keeps the extension enabled there (`capabilities.untrustedWorkspaces`) cannot be checked here.
