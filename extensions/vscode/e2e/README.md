# E2E tests

These tests start a real VS Code with this extension and check only what a VS Code alone can show:

- TypeScript 7, reading a `.vue` file through this extension's content mapper, reports diagnostics for it;
- the Vue language server starts, connects to the TypeScript 7 extension's TypeScript API and reports diagnostics;
- a request the editor sends gets an answer on each route: hover and definition from the TypeScript 7 extension, hover and completion from the Vue language server (that an answer comes back, not what it says);
- `vue.action.restartServer` restarts the server;
- `js/ts.format.*` settings win where the user set them, and `typescript.format.*` apply otherwise, although VS Code gives the defaults of both (formatting `format.vue` under each combination of `typescript.format.semicolons` and `js/ts.format.semicolons`);
- an entry of the TypeScript 7 extension's list, accepted in a template, replaces the whole name being typed (`$em`, `user.$pa`, `#fo`): VS Code takes a word of its own for an entry that comes without a range;
- the outline that VS Code joins from both servers has each symbol once, those of a script in its block;
- a JSX tag typed in a script is closed once, although two extensions watch the typing, and one undo opens it again;
- a rename from a script of a `.vue` file, and from a `.ts` file while no `.vue` file is open and the Vue language server has not started, also changes the shorthands of templates (`:count`, `{ count }`);
- a rename that starts on such a shorthand renames its variable, both when VS Code asks TypeScript first and when it asks this extension first;
- "Find File References" on a `.vue` file that is not open shows its imports in the References view, and leaves the workspace settings as they were; with no folder open it does without them;
- in Restricted Mode the extension activates for `.vue` files and starts no server.
- with a TypeScript file open at startup, which starts the TypeScript 7 extension's server before this extension registers its content mappers, both servers still report.
- with no folder open, TypeScript 7 reports an error in the script of a `.vue` file outside every tsconfig.

What a language feature answers (the hover text, the completion list, the diagnostics of particular code, ...) is tested without an editor in `packages/language-server/tests` and `test-workspace`; do not add them here.

They run only in CI (`.github/workflows/e2e.yml`), when files under `extensions/vscode/` change. Each run launches VS Code four times: `trusted.js` and `typescript-open.js` (which also opens `other.ts`) with `--disable-workspace-trust`, `restricted.js` without it, and `no-folder.js` with no folder, on a `.vue` file that it writes to a temporary folder. The workflow installs [TypeScript 7](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) into each launch and points it, in the user settings, at the TypeScript 7.1 of the repository (the pinned 1.0.2 bundles 7.0, which has no content mappers); the extension does not run in Restricted Mode. `workspace/` is the Vue project they open: it installs `vue` as a package of the pnpm workspace, so its files type-check as in a user's project. Its `rename/` and `references/` are projects whose tsconfig names the content mapper, as users set it up: only there TypeScript knows a `.vue` file that is not open. The tests themselves need no dependency: they are plain JavaScript loaded by the VS Code extension host, with the helpers in `utils.js`. A development extension is never disabled by Restricted Mode, so whether the manifest keeps the extension enabled there (`capabilities.untrustedWorkspaces`) cannot be checked here.
