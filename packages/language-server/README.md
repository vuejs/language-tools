# @vue/language-server

<p>
  <a href="https://www.npmjs.com/package/@vue/language-server"><img src="https://img.shields.io/npm/v/@vue/language-server.svg?labelColor=18181B&color=1584FC" alt="NPM version"></a>
  <a href="https://github.com/vuejs/language-tools/blob/master/LICENSE"><img src="https://img.shields.io/github/license/vuejs/language-tools.svg?labelColor=18181B&color=1584FC" alt="License"></a>
</p>

A Vue language server based on the [Language Server Protocol](https://microsoft.github.io/language-server-protocol/). This package provides an executable language server that can be integrated with any LSP-compatible editor.

## Installation

```bash
npm install @vue/language-server@alpha
```

The server works with any Vue Content Mapper of TypeScript 7.1, [`@vue/content-mapper`](https://www.npmjs.com/package/@vue/content-mapper) or another one.

## Command-Line Usage

After installation, the `vue-language-server` command is available:

```bash
# Start in stdio mode
vue-language-server --stdio

# Check version
vue-language-server --version
```

The server turns on the compile cache of Node.js, which keeps the compiled code in the temp directory so that the next start is faster; `NODE_DISABLE_COMPILE_CACHE=1` turns it off.

## Settings

The server reads settings from the client with the LSP `workspace/configuration` request when a request needs them, so a change applies to the next request without a restart. It keeps an answer only until the client sends `workspace/didChangeConfiguration`.

### `vue.server.excludeStyleLanguages`

- Type: `string[]`
- Default: `[]`

Style languages (the `lang` of `<style>` blocks, for example `scss`, `less`, `postcss` or `css`) that the built-in CSS service does not serve. Use it when another language server (for example [some-sass](https://github.com/wkillerud/some-sass)) serves these blocks, so that the results do not show two times.

For an excluded language, the built-in CSS service gives nothing in those blocks: completion, hover, diagnostics, navigation, rename, links, colors, folding and formatting. Formatting of those blocks is then the job of another tool. `v-bind()` in styles, the links between template classes and style blocks, and Emmet stay. Each value is its own language: `scss` does not include `postcss`.

A client answers the `workspace/configuration` request for the section `vue.server.excludeStyleLanguages` with the list, for example `["scss"]`. In VS Code, this is the `vue.server.excludeStyleLanguages` setting.

## Editor Integration

### VSCode

Simply install the [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) extension, which already includes this language server.

### Neovim

Configure the `vue_ls` config of [nvim-lspconfig](https://github.com/neovim/nvim-lspconfig):

```lua
vim.lsp.config('vue_ls', {
  cmd = { 'vue-language-server', '--stdio' },
})
vim.lsp.enable('vue_ls')
```

The client must also implement the [Client Requirements](#client-requirements).

### Sublime Text

See [sublimelsp/LSP-volar](https://github.com/sublimelsp/LSP-volar).

### Emacs

See [lsp-mode](https://github.com/emacs-lsp/lsp-mode) for Vue support.

## Programmatic Usage

If you need to start the language server within your own program:

```typescript
import { startServer } from '@vue/language-server/lib/server';

// startServer creates an LSP connection and starts listening
// Requires communication with the client via stdio or other means
startServer();
```

> **Note**: `startServer` creates a stdio-based LSP connection. The client must implement the requests described in [Client Requirements](#client-requirements).

## Client Requirements

Besides LSP, the client that starts this server must connect it to the editor's TypeScript 7 language server. VS Code does this in the Vue (Official) extension; other editors must:

1. Start the TypeScript 7 language server (`tsc --lsp --stdio`) with `initializationOptions: { runExternalCode: true }`, so that it loads the `contentMappers` of the project's tsconfig. `tsc --lsp` has no `--runExternalCode` flag.
2. Answer [`vue/typescriptApiConnection`](#vuetypescriptapiconnection-required).
   The server treats the files of every `contentMappers` entry that the client syncs to it as Vue files, whichever Content Mapper the entry names, and reads the entry's `options` as [Vue compiler options](../content-mapper#vue-compiler-options); so the client should sync only Vue documents (e.g. the `vue` language id).
3. Complete each rename of TypeScript with [`vue/completeRename`](#vuecompleterename), or a rename leaves the shorthands and the hyphenated props of templates, events like `my-event`, and class names like `.md\:flex`, with the old name. Ask [`vue/renameStart`](#vuerenamestart) first, or a rename cannot start on them.
4. Optionally, offer [`vue/fileReferences`](#vuefilereferences) as a command, to show where a Vue file is imported.
5. Optionally, pass `initializationOptions: { contentMappers: [...] }` to this server, in the tsconfig `contentMappers` format (e.g. `[{ "package": "@vue/content-mapper", "extensions": [".vue"] }]`), for files outside any tsconfig. These entries need `extensions`.

### `vue/typescriptApiConnection` (required)

The server asks which project owns a file from the editor's TypeScript 7 language server (`tsc --lsp --stdio` of the `typescript@7` package), through its API pipe. It sends this request to the client on first use, and again whenever the previous pipe stops working (e.g. after the TypeScript server restarted):

- Request (server → client): `vue/typescriptApiConnection`, no params.
- The client forwards `custom/initializeAPISession` with params `{}` to the TypeScript 7 language server, which replies `{ pipe }`.
- Response: `{ pipe: string, packageJsonPath: string }`, where `packageJsonPath` is the `package.json` of the `typescript@7` package that language server runs from. The server loads the matching `typescript/async` API client from it.

There is no fallback: until the client answers, requests wait, and if it fails, the server shows the error and requests fail.

Neovim sketch, assuming the TypeScript 7 client is named `typescript` and runs from the project's `node_modules/typescript`:

```lua
vim.lsp.config('vue_ls', {
  handlers = {
    ['vue/typescriptApiConnection'] = function()
      local typescript = vim.lsp.get_clients({ name = 'typescript' })[1]
      if not typescript then
        return nil, vim.lsp.rpc.rpc_response_error(-32603, 'TypeScript 7 language server is not running')
      end
      local response = typescript:request_sync('custom/initializeAPISession', {}, 10000)
      if not response or response.err then
        return nil, response and response.err or vim.lsp.rpc.rpc_response_error(-32603, 'timeout')
      end
      return {
        pipe = response.result.pipe,
        packageJsonPath = vim.fs.joinpath(typescript.config.root_dir, 'node_modules/typescript/package.json'),
      }
    end,
  },
})
```

### `vue/completeRename`

TypeScript 7 renames in scripts and templates, but it leaves out the shorthands of templates: after a rename of `count`, `:count` and `{ count }` still have the old name and the template reads a variable that is gone. It also leaves out the hyphenated name of a prop: after a rename of the prop `fooBar`, `foo-bar="x"` is still there. This request adds their edits, such as `:count="total"`, `{ count: total }` and `baz-qux="x"`, also in Vue files that are not open.

The names of events are strings. TypeScript 7 leaves out those with a hyphen: this request renames `defineEmits(['my-event'])` together with each `emit('my-event')` of the component. And TypeScript 7 takes equal strings for one name: after a rename of `'open'` in `function set(mode: 'open' | 'close')`, a component with `defineEmits(['open', 'close'])` would emit another event. This request takes such edits out.

In a `<style>`, a class name can need escapes: `.md\:flex` for the class `md:flex`. TypeScript 7 leaves such a name out, and writes a new name without its escapes. This request writes both as CSS has them.

- When: each time that the TypeScript 7 language server answered `textDocument/rename` with edits, for a file of any language, before the client applies them.
- Request (client → server): `vue/completeRename`, with the `textDocument`, `position` and `newName` of the rename and the `changes` of TypeScript's answer.
- Response: `{ changes }`, with the edits of TypeScript, corrected where they are in a `<style>` or at the name of an event, and those that it left out.
- The client should drop the answer when a document changed after the rename began. When the request fails, the edits of TypeScript are still valid, but these names may stay as they were, so tell the user.

In VS Code, the Vue extension sends it from the `registerLspMiddleware('textDocument/rename', …)` hook of the TypeScript extension. A rename that involves no Vue file comes back as it was.

### `vue/renameStart`

TypeScript 7 refuses a rename that starts on a shorthand of a template, such as `:count` or `{ count }`, on the hyphenated name of a prop or an event, such as `foo-bar="x"` or `emit('my-event')`, or on a class name with escapes, such as `.md\:flex`. This request says where the same rename can start instead: usually at the declaration of `count` or of the prop `fooBar`, which may be in another file, or at the class in the template.

- When: for a Vue file, before the client sends `textDocument/prepareRename` or `textDocument/rename` to the TypeScript 7 language server.
- Request (client → server): `vue/renameStart`, with a `textDocument` and a `position`.
- Response: `{ range, placeholder, start: { uri, position } }`, or `null` when the position is not on such a name, and the rename starts where the user asked. `range` and `placeholder` are what `textDocument/prepareRename` answers (the placeholder of `:foo-bar` is `fooBar`, that of `emit('my-event')` is `my-event`, that of `.md\:flex` is `md:flex`); send `textDocument/rename` and `vue/completeRename` with `start`. There is no `start` when TypeScript has nothing to rename, as only styles have the class or the event has a hyphen at each place: then send `vue/completeRename` alone, with the position of the user and `changes: {}`. The request fails, with a message for the user, when the variable or the prop cannot be renamed, e.g. because a library declares it.

Neovim sketch, for the `typescript` and `vue_ls` clients of the sketch above:

```lua
local function rename(new_name)
  local typescript = vim.lsp.get_clients({ name = 'typescript' })[1]
  local vue = vim.lsp.get_clients({ name = 'vue_ls' })[1]
  local params = vim.lsp.util.make_position_params(0, typescript.offset_encoding)
  local start = vue and vim.bo.filetype == 'vue' and vue:request_sync('vue/renameStart', params, 10000)
  if start and start.err then
    vim.notify(start.err.message, vim.log.levels.WARN)
    return
  end
  params.newName = new_name
  local function complete(edit)
    params.changes = edit.changes
    vue:request('vue/completeRename', params, function(vue_err, completed)
      if vue_err then
        vim.notify('Vue files may still have the old name', vim.log.levels.WARN)
      end
      vim.lsp.util.apply_workspace_edit(completed or edit, typescript.offset_encoding)
    end)
  end
  if start and start.result and start.result ~= vim.NIL then
    if not start.result.start then
      complete({ changes = vim.empty_dict() })
      return
    end
    params.textDocument = { uri = start.result.start.uri }
    params.position = start.result.start.position
  end
  typescript:request('textDocument/rename', params, function(err, edit)
    if err or not edit then
      return
    end
    complete(edit)
  end)
end
```

### `vue/fileReferences`

Where a Vue file is imported: `Card.vue` gives the `'./Card.vue'` of each `import Card from './Card.vue'`, `export … from`, `import()` and `typeof import()`. TypeScript 7 has no request for it yet ([microsoft/TypeScript#63806](https://github.com/microsoft/TypeScript/issues/63806)); this one goes away when it has.

- When: the user asks for it, for a Vue file that the client has open.
- Request (client → server): `vue/fileReferences`, with a `textDocument`.
- Response: `Location[]`, empty when no file imports it. The request fails when TypeScript has no project for the file.
- It searches the projects that TypeScript searches for "Find All References": those that are loaded, and those that a tsconfig above the file connects with it by `references`. Another project is searched once a file of it was opened.

Neovim sketch, for the `vue_ls` client of the sketch above:

```lua
local function file_references()
  local vue = vim.lsp.get_clients({ name = 'vue_ls' })[1]
  local params = { textDocument = vim.lsp.util.make_text_document_params() }
  vue:request('vue/fileReferences', params, function(err, locations)
    if err then
      vim.notify(err.message, vim.log.levels.WARN)
      return
    end
    vim.fn.setqflist({}, ' ', { title = 'File references', items = vim.lsp.util.locations_to_items(locations, vue.offset_encoding) })
    vim.cmd.copen()
  end)
end
```

## Related Packages

- [`@vue/language-service`](https://github.com/vuejs/language-tools/tree/master/packages/language-service) - Language service plugins
- [`@vue/content-mapper`](https://www.npmjs.com/package/@vue/content-mapper) - Vue file parsing and IR; TypeScript 7 content mapper for Vue files

## License

[MIT](https://github.com/vuejs/language-tools/blob/master/LICENSE) License
