# E2E tests

These tests start a real VS Code with this extension and check only what a VS Code alone can show:

- TypeScript (Native Preview), reading a `.vue` file through this extension's content mapper, reports diagnostics for it;
- the Vue language server starts, connects to Native Preview's TypeScript API and reports diagnostics;
- a request the editor sends gets an answer on each route: hover and definition from Native Preview, hover and completion from the Vue language server (that an answer comes back, not what it says);
- `vue.action.restartServer` restarts the server;
- the language client answers the server's requests for `typescript.*` settings with VS Code's unified `js/ts.*` settings where the user set them (formatting `format.vue` under each combination of `typescript.format.semicolons` and `js/ts.format.semicolons`) (an expected failure in v4: it formats no script block yet);
- a rename from a script of a `.vue` file, and from a `.ts` file while no `.vue` file is open and the Vue language server has not started, also changes the shorthands of templates (`:count`, `{ count }`);
- in Restricted Mode the extension activates for `.vue` files and starts no server.
- with a TypeScript file open at startup, which starts Native Preview's server before this extension registers its content mappers, both servers still report.

What a language feature answers (the hover text, the completion list, the diagnostics of particular code, ...) is tested without an editor in `packages/language-server/tests` and `test-workspace`; do not add them here.

They run only in CI (`.github/workflows/e2e.yml`), when files under `extensions/vscode/` change. Each run launches VS Code three times: `trusted.js` and `typescript-open.js` (which also opens `other.ts`) with `--disable-workspace-trust`, `restricted.js` without it. The workflow installs [TypeScript (Native Preview)](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) into each launch and points it, in the user settings, at the TypeScript 7.1 of the repository (its bundled 7.0 has no content mappers); Native Preview does not run in Restricted Mode. `workspace/` is the Vue project they open: it installs `vue` as a package of the pnpm workspace, so its files type-check as in a user's project. Its `rename/` is a project whose tsconfig names the content mapper, as users set it up: only there TypeScript knows a `.vue` file that is not open. The tests themselves need no dependency: they are plain JavaScript loaded by the VS Code extension host, with the helpers in `utils.js`. A development extension is never disabled by Restricted Mode, so whether the manifest keeps the extension enabled there (`capabilities.untrustedWorkspaces`) cannot be checked here.
