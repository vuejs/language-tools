# Vue TypeScript content mapper

`@vue/content-mapper` transforms Vue single-file components into the
TypeScript or JavaScript code that TypeScript checks. It reads Vue files into an IR
(intermediate representation) and generates that code from it. It implements the TypeScript
7.1 Content Mapper protocol.

The parser, the IR and the script analysis are also exported for other tools, such as the Vue
language server (see [Using the package from code](#using-the-package-from-code)). As of 4.0,
`@vue/language-core` is merged into this package.

## Configuration

The mapper needs TypeScript 7.1 or later and Node.js 20.19 or 22.12 and later, as the `engines`
of its `package.json` declares (the other packages of version 4 declare the same). It parses
scripts through a TypeScript API process that the mapper starts.

Install the mapper beside TypeScript 7.1:

```sh
npm i -D typescript @vue/content-mapper@alpha
```

A project that keeps `typescript` on an older version for other tools can install TypeScript 7.1 under
the alias `@typescript/native` instead (`npm i -D @typescript/native@npm:typescript@^7.1`): the mapper
takes `typescript` when it is 7.1 or later, and `@typescript/native` otherwise.

Then add it to `tsconfig.json`:

```jsonc
{
	"contentMappers": [
		{
			"package": "@vue/content-mapper",
			// optional from TypeScript 7.1
			"extensions": [".vue"]
		}
	]
}
```

From TypeScript 7.1, an entry without `extensions` is for the `.vue` files, which the mapper's
`package.json` declares, in `tsc` and in the editor. Listing `extensions` replaces that default, and
TypeScript 7.1 beta requires it.

When several entries can map a file, as two for `.vue` files that `include` tells apart, the Vue language
server, which gives the editor features of the Vue extension, reads the file with the options of the entry
that TypeScript maps it through.

Run TypeScript with external plugins enabled:

```sh
tsc --runExternalCode --noEmit
```

The TypeScript language server (`tsc --lsp --stdio`) has no `--runExternalCode` flag; editor clients
enable the mapper with `initializationOptions: { runExternalCode: true }` in its `initialize` request.
In VS Code, the TypeScript 7 extension does this through its `js/ts.contentMappers.enabled`
setting.

In a monorepo, install the mapper in the package whose `tsconfig.json` names it, or open the repository
root as the workspace. If the mapper is hoisted to the root `node_modules` and the editor opens only a
sub-package, TypeScript refuses it as outside the open workspace (TS18124).

### Packages that ship `.vue` files with declarations

A component library may publish its compiled `.vue` files with a declaration file beside each
(`Table.vue.d.ts` or `Table.d.vue.ts`), and export types that exist only in those declarations.
Which of the two files an import resolves to is TypeScript's decision: a file of a mapped extension
goes to the mapper, unless the entry's `include` leaves it out; then, from TypeScript 7.1, the
import resolves to the declaration file. So give the entry an `include` that covers your own
sources and not `node_modules`:

```jsonc
{
	"contentMappers": [
		{ "package": "@vue/content-mapper", "extensions": [".vue"], "include": ["src/**/*"] }
	]
}
```

Without it, the library's `.vue` files are mapped from their compiled source, and a type that only
the declaration exports is reported as missing (`TS2305: Module ... has no exported member`).

An entry's `format` option decides how its files are parsed, whatever their extension: `"sfc"`
(the default) for single-file components, or `"vitepress"` for VitePress markdown, where the
template is what VitePress gives to Vue — the HTML of the page and the `{{ }}` of its text, also in
inline code, in indented code and in a fence like `js-vue`, but not in other fences or in `::: v-pre` —
and `<script>` / `<style>` are the blocks that VitePress takes out of the page, or `"petite-vue"` for
petite-vue HTML pages, where the page outside `<script>` / `<style>` is the template and its
expressions can also read globals. The last classic script and the last module script of such a page
are checked; the editor marks the others. A plugin can provide more formats, which `format` selects by
name.
Register the same package once per format:

```jsonc
{
	"contentMappers": [
		{ "package": "@vue/content-mapper", "extensions": [".vue"] },
		{ "package": "@vue/content-mapper", "extensions": [".vue.md"], "options": { "format": "vitepress" } }
	]
}
```

Both entries share one mapper process; each keeps its own options.

Entries may have the same extension when their `include` tells the files apart. An entry with `include`
wins over one without:

```jsonc
{
	"contentMappers": [
		{ "package": "@vue/content-mapper", "extensions": [".vue"] },
		{
			"package": "@vue/content-mapper",
			"extensions": [".vue"],
			"include": ["docs"],
			"options": { "format": "vitepress" }
		}
	]
}
```

For CLI-only projects, `"options": { "languageFeatures": false }` skips
language-feature flags while preserving source spans used for diagnostics.
Vue compiler options (e.g. `target`, `plugins`) go directly in the same options object:

```jsonc
{
	"contentMappers": [
		{
			"package": "@vue/content-mapper",
			"extensions": [".vue"],
			"options": { "target": 3.5, "plugins": ["@vue/language-plugin-pug"] }
		}
	]
}
```

The tsconfig's top-level `vueCompilerOptions` field is not read by the mapper; move its
contents into the entry's `options`. A tsconfig that declares its own `contentMappers`
replaces the inherited entries, options included. The Vue VS Code extension contributes a
conditional JSON schema for these options when the mapper package is `@vue/content-mapper`.

The mapper uses dynamic project configuration so Vue compiler options, the installed Vue
version, and the plugins participate in cache invalidation: the path and content of each plugin's
entry file and the `name@version` of its package, whose `package.json` is watched too.

`plugins` take part in building the IR through their `ir` export (see
[Plugins](#plugins)). A plugin that fails to load — a missing module, a module that
throws, a v3 `VueLanguagePlugin` export, or a format or template language that is built in or
already provided — is reported as an option diagnostic at its `plugins` entry, and a `format` that
neither the mapper nor a plugin provides is reported at `format`.

A key that is no option, or a value that an option does not take, is reported at its place in the
tsconfig and has no effect: the rest of the options hold.

## Vue compiler options

The keys of an entry's `options` other than `languageFeatures` are Vue compiler options, which
`resolveVueCompilerOptions` resolves; the main ones are below. `@vue/language-server` reads them from the entry of a Vue file the same way,
whichever Content Mapper the entry names, so another Vue Content Mapper that accepts these keys in
its `options` gets the same language server behavior.

### File handling options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `target` | `number \| 'auto'` | `'auto'` | Vue version, e.g. `3.5`; `99` is the latest one. `'auto'` reads from `node_modules/vue/package.json`. |
| `format` | `'sfc' \| 'vitepress' \| 'petite-vue' \| string` | `'sfc'` | How files are read: by a built-in format (see [Configuration](#configuration)) or one of the `formats` of a plugin. A `format` that nothing provides is an error, and no file is read. |
| `plugins` | `(string \| { name: string, ... })[]` | `[]` | [Plugins](#plugins) that change how the IR is built, e.g. [`@vue/language-plugin-pug`](../language-plugin-pug), and the code that this mapper generates ([Codegen plugins](#codegen-plugins)). |

### Type checking options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `strictCssModules` | `boolean` | `false` | Strictly check CSS Modules class names. |

### Advanced options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `lib` | `string` | `'vue'` | Vue package name, used for generating import statements. |
| `vapor` | `boolean` | `false` | Enable Vapor mode for all Vue SFCs. |
| `jsxSlots` | `boolean` | `false` | Use JSX-style slots types. |
| `dataAttributes` | `string[]` | `["data-*"]` | Attribute patterns allowed on native elements and components, also as the keys of a `v-bind` object. Components still check the types of matching declared props. |
| `resolveStyleClassNames` | `boolean \| 'scoped'` | `'scoped'` | Resolve class names in styles. |

### Comment options

A top-level comment of an SFC in the form `<!-- @<option> <value> -->`, where `<value>` is JSON, sets
that option for the file over the options of the entry, e.g. `<!-- @strictCssModules true -->`. A
comment does not set `target`, `format`, `typesRoot` or `plugins`; they stay as the entry resolves
them, and so does an option that the comment gives a value which the option does not take. A comment
keeps the macro lists that the plugins of the entry add, and a macro list that it sets
replaces them.

The editor warns about such a comment if it has no effect: a value that the option does not take or
that is not JSON, an option that a comment does not set, one that v4 removed, and a misspelled one. Any
other `@` comment is not an option and has no warning (`@license MIT`, `@version 1.5`). `tsc` does not
report them: TypeScript reports no type errors of the project as long as a content mapper has an error in
a file.

### Fallthrough attributes

An attribute or listener that a component of a Vue file does not declare falls through as it does
in Vue, and is checked against what receives it there: the root of the template (each root of its
`v-if` branches, of which one renders), every element that binds `v-bind="$attrs"`, and the root of
that root when it is a component in turn. `<MyButton type="submit" />` is checked against the
`<button>` that `MyButton` renders, and completion, hover and go to definition of `type` lead there.
There is nothing to turn on.

As in Vue, `aria-label` and `ariaLabel` are the same prop of a component, whichever of the two it
declares. An element takes the name as it is written: `ariaLabel` on a component that passes its
attributes to a `<button>` is an error, and `aria-label` is not.

- When nothing receives the attributes (several roots, a `<slot>` or text as the root, or
  `inheritAttrs: false`, and no `$attrs`), an attribute the component does not declare is an error:
  Vue warns about it or drops it.
- A component that may use its attributes where its template does not show it takes any attribute:
  one without a template, one that calls `useAttrs()` or reads `$attrs` in an expression, and one
  whose options have `render`, a `setup` that takes the context, `mixins` or `extends`. So does a
  component that is no Vue file (`defineComponent` in a script, a functional component) and one of
  a library whose declarations do not say what its attributes fall through to.
- A prop that the root requires, and that the component neither passes it nor declares, is required
  of whoever uses the component, through every level of wrapping: with `<BaseInput>`, which requires
  `modelValue`, as the root of `MyField`, the error is at `<MyField />` and not in `MyField`. A prop
  that the component declares does not fall through: when the root requires one of that name, the
  component is to pass it, and the error is at the root. Of several roots of which one renders
  (`v-if` and `v-else`), what every one of them requires is required of the user. A root that may
  not render (`v-if` without `v-else`) and `<component :is>` require nothing of the user, and so
  does a component of the two cases above.
- A component that declares no emits and may emit (`$emit` in its template, or a `<script>` with
  component options) takes any listener, as `emit` calls the listener of an event that is not
  declared. With `defineEmits` or `emits`, only the listeners of those events and of the root.
- To pass an attribute that the receiving element or component does not declare, declare it as a
  prop of the component, or list its name in `dataAttributes` (as `data-*` is).

## Plugins

A `plugins` entry names a module, resolved from the directory of the tsconfig (the working directory
of the mapper for a project without one); an object entry passes the rest of its keys to the module
as its `config`. A module takes part in a mode by exporting its key, so nothing switches modes:

```ts
import type { VuePluginModule } from '@vue/content-mapper';

// Changes the IR, so every IR builder reads it: this mapper, other Content Mappers built on the IR of
// @vue/content-mapper, and the language server.
export const ir: VuePluginModule['ir'] = ({ config, vueCompilerOptions }) => ({
  // Formats that `format` selects by name.
  formats: {
    'my-format': {
      // The blocks of the file (`VueFormatResult`): each block's `content` at its `offset` in the file, and the
      // `element` range only for a block written as an element, like the blocks of an SFC. `content` is the text of the
      // file; where the format wrote blanks instead, as for a code block of Markdown, the range is in `blanks`. Every
      // block sets its `lang`; the IR has no default language, and reading the `lang` of a block without one throws.
      // `comments` has the top-level comments, which can set options for the file: the `content` between the delimiters
      // of each, at its `offset` in the file, or none.
      // The editor shows the `errors`, and the `warnings` about what is not read of a file without an error.
      parse(fileName, content) { /* return a VueFormatResult */ },
      update(oldResult, { start, end, newText }) { /* optional: return a new result, with the offsets after the edit, that keeps the objects of oldResult for the untouched blocks (oldResult itself for an edit that changes nothing) without changing oldResult, or undefined to parse the file again */ },
    },
  },
  // Template languages, by the `lang` of `<template>`: the HTML of `source`, as the pieces of muggle-string
  // (`Piece`): new text, and `{ start, end, text? }` ranges of `source`.
  templateCompilers: {
    'my-lang'(source) {
      return { pieces: toPieces(source) };
    },
  },
  // Applied in `plugins` order to the options of every template compiler.
  resolveTemplateCompilerOptions(options) {
    return options;
  },
  // Calls to read as a macro of the key, added to `vueCompilerOptions.macros`.
  macros: {
    defineProps: ['$defineProps'],
  },
});
```

`ir` is a `VueIRPlugin` or a function of the entry's `config` and the resolved `vueCompilerOptions`
that returns one. The `codegen` export contributes to the code that this mapper generates
(`VueCodegenPlugin`, see [Codegen plugins](#codegen-plugins)).

- The `ir` export of a plugin is created once for the resolved `plugins`. Its `macros` add calls to
  the lists of `vueCompilerOptions.macros`, in `plugins` order, after the lists of the options, so the
  resolved options name every macro call that the IR reads. Such a call is that macro, typed as it; a
  call whose value differs (e.g. refs of the props) is not one, and declares what it adds through the
  `codegen` export. A key that is not a macro, or a value that is not a list of names, is a load error.
- A format or template language belongs to the one plugin that provides its key. Providing a built-in
  key (`sfc`, `vitepress`, `petite-vue`, `html`, `md`) or a key of an earlier plugin is a load error,
  and that key of the plugin is not used.
- A template language only converts to HTML (`TemplateHTML`). The host compiles the text of the pieces
  and gives every location of the AST, and of the compiler's errors and warnings, the offsets of
  `source`: an HTML offset into a range gets the source offset as far into it, up to its end; one that
  several ranges cover, their ends included, gets the greatest source offset, one that no range covers
  gets -1 (no source), and a location of which only one end has a source gets -1 at both ends.
  `ignoreError(error, html)` drops compiler errors that come from the conversion rather than the
  template; `html` is the text of the pieces, which the offsets of `error` index.
- Script and style blocks are always read by the built-in compilers: the script AST is a TypeScript
  `SourceFile`, and the style scanner does not depend on the style language.
- The embedded documents of the language service are built in, including the document of a `pug`
  template, so a plugin has no part in them.
- A module that exports a function, an array, or an object with `version` is a `VueLanguagePlugin` of
  v3 and fails to load with: "VueLanguagePlugin functions are no longer supported; export `{ ir: … }`
  (see the @vue/content-mapper README)".

The mapper reports the plugins that fail to load as option diagnostics (see
[Configuration](#configuration)). It watches each plugin's entry file and the `package.json` of its
package, and the language server creates a project's IR again when one of them changes.

## Codegen plugins

A plugin module may also export `codegen`, which contributes to the code that this mapper
generates. It is defined and read by `@vue/content-mapper` alone: the language server never loads
it, and other Content Mappers may ignore it. vue-component-meta loads no plugin itself; it reads
components through the Content Mappers of the tsconfig.

```js
// route-plugin.js, listed as `{ "name": "./route-plugin.js" }` in `plugins`:
// `useRoute()` of `Page.vue` reads the route `/Page`, and so does `$route` of its template
const path = require('node:path');

exports.codegen = ({ ts, fileName, ir, name }) => {
	const route = JSON.stringify('/' + path.basename(fileName, '.vue'));
	const Route = name('Route');
	return {
		rewrite({ scriptSetup }) {
			ir.scriptSetup?.ast.forEachChild(function visit(node) {
				if (
					ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'useRoute'
					&& !node.typeArguments
				) {
					scriptSetup.insertAfter(node.expression.end, `<${route}>`);
				}
				node.forEachChild(visit);
			});
		},
		declarations: () => [`type ${Route} = import('vue-router').RouteLocationNormalizedLoaded<${route}>;`],
		templateContext: () => [`{ $route: ${Route} }`],
	};
};
```

`codegen(file, ctx)` is a `VueCodegenPlugin`. It runs for each snapshot of each file, in `plugins`
order after the built-in plugins of the mapper (slots, fallthrough attributes, template refs, root
element, style, emits, props, models), and gives the `VueCodegenFilePlugin` of the file: an
optional `rewrite` of the user's code, and functions that give its code in the slots of the
generated code. `ctx` holds the entry's `config`, the options of the plugin, the resolved
`vueCompilerOptions`, and `projectDirectory`: the directory that the options of the entry resolve
from, as its `plugins` do, which is the directory of the tsconfig, or the working directory of the
mapper for a project without one. A relative path in `config` resolves from it. `file` holds the
TS 7.1 AST API that parsed the scripts (`ts`), `fileName`, the IR, its analysis (resolved options,
with SFC comment options, and script ranges), `name` and `template`. Walk ASTs with
`node.forEachChild`. A `codegen` export that is not a function is reported as an option diagnostic at
the `plugins` entry. A plugin whose `codegen` or hook throws for a file, or gives what is not valid
for it (e.g. a hook that is not a function or not one of `VueCodegenFilePlugin`), contributes nothing
to the file, and the failure is reported as a type error at the start of the file. Another failure of
the code generation of a file is reported there too, with no other code. TypeScript reports no type
errors in a JavaScript file without `checkJs`, so there the mapper reports the failure as an error of
its own. TypeScript treats that as a syntax error: it reports the type errors of the project once the
failure is gone.

`codegen` and its hooks must be pure functions of `file` and `ctx`: no file system, no environment,
no cache shared across projects. The mapper hashes the plugin's entry file, its package's
`name@version`, the entry config and `projectDirectory` into the project identity, so nothing else is
tracked. Data from
elsewhere reaches TypeScript through type imports (`import('…')`), which TypeScript resolves and
watches. The mapper runs each hook at most once for a snapshot: `rewrite` first, and a slot when it
needs it, so what the hooks share belongs in the closure of `codegen`, and a slot can place what
`rewrite` cut.

`file.name(hint)` gives the name of an identifier that the plugin declares: `__VLS_<hint>`, or that
with `$<n>` when the generated code or a plugin before took it; the same hint gives the same name.
It names only while `codegen` runs, so that each snapshot gives the plugins the same names. Plugins
never see the names of the generated code: `file.template` gives, as type code that reads in the
scope of the template, what the template declares — `instanceType(node)` of a component,
`elementType(tag)`, `slotOutletTypes(node)`, `fallthroughAttrsType()`, and for the `fallthroughLink`
and `fallthroughRequired` slots `fallthroughTargetType()`, `fallthroughLinkType(passedOut)`,
`fallthroughNeedsType()` and `fallthroughRequiredType(passedOut)`. The template declares an instance, the props of the slot outlets and
the fallthrough attributes only for the plugins that read them by their `templateReads` hook, so
that a file without them declares nothing that no code reads. The template is open as this data
only; its walk, scopes and interpolation stay in the mapper.

The code of a slot is a `VueCodegenPiece` or pieces in order: plain strings, which map nowhere and
report no diagnostics, and ranges `{ source, start, end, data: { features }, text? }` of a block
`source`, mapped there with the given features (e.g. `scriptFeatures`). A range without `text` copies
the text of the block; with `text`, the text maps to the range char by char when it is as long as the
range, and as a whole otherwise (e.g. to report a diagnostic there). The code of a slot can also
hold slices that the writers of the plugin cut; the mapper places the code of each slot once, so a
slice there moves its chars, with the edits of all plugins in them, into the slot. A piece that is
not text or a range of a block of the file, and a slice that the writers of the plugin did not cut,
throw.

```js
// define-prop.js: `defineProp<number>('count')` in `<script setup>` declares the prop `count`, which
// the template reads; the type argument moves into the props, and the rest of the call goes
const { scriptFeatures } = require('@vue/content-mapper');

exports.codegen = ({ ts, ir }) => {
	const block = ir.scriptSetup;
	const props = [];
	return {
		rewrite({ scriptSetup }) {
			for (const statement of block?.ast.statements ?? []) {
				const call = ts.isExpressionStatement(statement) ? statement.expression : undefined;
				if (
					call && ts.isCallExpression(call) && ts.isIdentifier(call.expression)
					&& call.expression.text === 'defineProp' && call.typeArguments?.length === 1
					&& call.arguments.length === 1 && ts.isStringLiteral(call.arguments[0])
				) {
					const [type] = call.typeArguments;
					const start = type.getStart(block.ast);
					scriptSetup.replace(statement.getStart(block.ast), start, '');
					scriptSetup.replace(type.end, statement.end, '');
					props.push({
						key: call.arguments[0].text,
						type: scriptSetup.cut(type, { data: { features: scriptFeatures } }),
					});
				}
			}
		},
		props: () => props.map(({ key, type }) => ({ type: [`{ ${JSON.stringify(key)}: `, type, ' }'] })),
	};
};
```

| Slot | Where the mapper places it | What its code can reference |
|---|---|---|
| `templateContext` | Object types spread into the template context, after the component instance and before its props and emits | the setup scope of a script setup component, else the module scope |
| `templateBody` | Statements in the template function, before the code of the template | the setup scope of a script setup component, else the module scope |
| `scopeTypes` | `{ name, code }`: types in the scope of the generated code, before the template function, each by a name that `file.name()` gave the plugin. The code of the plugin reads one as `typeof <name>`, in the slots of the setup scope, of the template and of the component | the setup scope of a script setup component, else the module scope |
| `templateTypes` | `{ name, code }`: types at the end of the template, each by a name that `file.name()` gave the plugin. The code of the plugin reads one as `typeof <name>`, in the slots of the setup scope, of the template and of the component | the scope of the template |
| `templateDollars` | Object types intersected into the `$` names that the template reads (`$slots`, `$attrs`, `$refs`, `$el`) | the scope of the template |
| `elementEnd` | A map of elements of the template to code after their props, before their children | the scope of the template at the element |
| `setupBody` | `<script setup>` only: statements in the setup function, after the user's code | the setup scope |
| `props` | `<script setup>` only: `{ type?, local?, runtime?, defaults? }`, props of the component: an object type in `defineProps<…>` form, the type that the template reads in its place (e.g. `typeof props`), an expression of their runtime option, and the type of an object of the `default` options of props, which the props of each declaration take. `local` and `defaults` are text only, and so is `type` with them. The component declares its props by their types from Vue 3.5 when none has a runtime option, and else by the runtime options, with options for the types | the setup scope |
| `expose` | `<script setup>` only: object types intersected into what the component exposes (`defineExpose` form) | the setup scope |
| `emits` | `<script setup>` only: `{ type?, emit? }`, emits of the component: an object type in `defineEmits<…>` form (`{ event: [args] }` without `emit`), and the type of their emit function, text only, e.g. `typeof emit` (with it, `type` is text only too). The component checks against the intersection of the types from Vue 3.5 when each has one, and else against the emit functions, which also type `$emit` | the setup scope |
| `generic` | Text only, `<script setup>` only: type parameters of the component, after those of its `generic` attribute; with one, the component is generic. An error in JavaScript, which has no type parameters | the module scope |
| `declaredSlots` | Text only: an expression of the slots that the component declares (e.g. what `defineSlots` returns), which each slot outlet of the template is checked against instead of giving types to infer the slots from | the setup scope |
| `componentSlots` | Text only: object types intersected into the slots of the component (`defineSlots` form), which a parent's slots are checked against; a component that only `<script>` declares takes them as the `slots` option of its options; without one, the component takes any slot, as in Vue | where the mapper declares the component |
| `fallthroughLink` | Text only: types of what the attributes of the component fall through to, which the component names on its type (`__VLS_ft`; a generic component in the context that its call returns) for a user of the component to look up the attributes it writes that the component does not declare; of several, one renders | where the mapper declares the component |
| `fallthroughRequired` | Text only: types of the names of the attributes that a user of the component must write, which the component names with what its attributes fall through to; without a `fallthroughLink` it is not read | where the mapper declares the component |
| `exposedInstanceTypes`, `componentOptions` | `<script setup>` only: object types intersected into what a generic component exposes, and options of a component that is not generic, after its props | where the mapper declares the component |
| `elements` | The tag → element type map of native elements, which replaces the DOM one in the file | the module scope |
| `declarations` | Statements at module scope, after the user's code | the module scope |
| `exports` | `names`: named exports of the component. `default: false`: no synthetic default export (a user `export default` in `<script>` stays). `docComment`: the range of a doc comment (one block comment) of a script block, copied onto the exports of the component | — |

Slots combine in `plugins` order, after the code of the built-in plugins. Arrays, the codes of an
element in `elementEnd` and `exports.names` are concatenated, and names are de-duplicated. For
`elements`, `exports.default` and `exports.docComment`, the first plugin that sets one wins; one
plugin at most gives `declaredSlots`. Slots
that are not valid, such as a doc comment out of its block or a scope type or template type that
`file.name()` did not name, throw.

`rewrite(writers)` runs after the `rewrite` of the plugins before it. `writers.script` and
`writers.scriptSetup` are the writers of the plugin for the file's script blocks (`undefined` without
the block, as `ir.script` and `ir.scriptSetup` are, so check for it; an empty script beside another one
is no block of the component, as Vue drops it): they edit at offsets of the block's content, and cut nodes of the block's AST. Inserted code is `VueCodegenCode`: `VueCodegenPiece`s, slices, or arrays of them.
Inserts and replacements never conflict. `insertBefore(offset, code)` attaches code to the char at
`offset` (at the end of the block, to the end of the block), `insertAfter(offset, code)` to the char
before `offset` (at the start of the block, to the start of the block), and the code goes wherever
the mapper copies that char. `replace(start, end, code)` drops the chars of `start..end` and puts
`code` in the place of the first; the code attached to them stays. Removals of several plugins are
united. `cut(node, { data, placeholder })` returns a slice of the text of `node`, a node inside the
AST of the block, from its start without trivia to its end, with all the edits in it, which renders
wherever and as often as it is inserted or placed in a slot; a slice that is placed nowhere throws, as
`replace` removes code (a plugin renders no slice: its `render` throws, as each rewrite of the script blocks replays the
cut as a slice of its own, and a writer takes only the slices that the writers of its plugin cut). Nodes nest or are disjoint, so the cuts of all plugins and the mapper do too. Its chars map with `data.features` (e.g.
`scriptFeatures`), and `placeholder` takes their place where they are cut from. When the mapper
moves a range of the user's code (e.g. the type argument of `defineProps` into a type alias), the
inserts attached to its chars move with it. At one char, the code nests: a later plugin sits outside
an earlier one, and the mapper outside all. So inserts before the char come outermost first, and
inserts after the char come innermost first. The edits of one plugin at one place keep their order.
An edit out of the range of its block, a replacement of no char, a cut of what is not a node inside
the AST of the block or of a node of no char, a cut without integer features, and code that is not
valid throw. The start of each script block always maps one empty position, so that
an edit of the generated code there (e.g. an auto import) maps back even when all its chars are
removed.

Unsupported, since they would need generated structure that a contribution cannot reach without
depending on generated names: wrapping the template (e.g. checking its root as the default slot of
a layout component), template expressions in custom blocks, and intersecting a type into the default
export.

## Generated code

Each transform selects its virtual extension through the Content Mapper
protocol, following the `lang` of the file's script blocks: `.ts` for `lang="ts"`,
`.tsx` for `lang="tsx"`, `.js` for plain JavaScript and `.jsx` for `lang="jsx"`.
JavaScript components are generated as JavaScript with JSDoc types, so they are
checked like other JavaScript files (`checkJs` / `@ts-check`).

Vue template `@vue-ignore` and `@vue-expect-error` comments are emitted through
TypeScript content-mapper diagnostic directive mappings.

## Using the package from code

TS 7.1 starts the mapper as `node start.js`, as `typescript.contentMapper` of `package.json`
declares. `start.js` turns on the compile cache of Node.js, which keeps the compiled code in the
temp directory so that the next start is faster (`NODE_DISABLE_COMPILE_CACHE=1` turns it off), and
then imports `server.js`, which serves the mapper. These two are the only modules with side effects,
and are not meant to be imported; a host that bundles the mapper into one file bundles `server.js`,
which has no dynamic import. The other entries are for code that builds on the mapper. None of them depends on Volar. They are ES
modules, which CommonJS code can `require` on the Node.js versions that the mapper needs.

| Entry | Exports | For |
| :--- | :--- | :--- |
| `@vue/content-mapper` | The parser (`parse`), the IR (`createIRPipeline`, `createVueSource`) and its analysis, the options (`resolveVueCompilerOptions`, `VueCompilerOptions`), the plugin types (`VuePluginModule`, `VueIRPlugin`, `VueCodegenPlugin`, ...), the mapping features (`scriptFeatures`, ...) and the protocol types (`SpanMapKind`, `SpanMapFeature`, ...) | Plugin authors, and editor packages such as the language server; it loads no code generation |
| `@vue/content-mapper/mapper` | `createContentMapper`, `resolveMapperOptions`, `getProjectDirectory`, `toOptionDiagnostics`, `OptionDiagnosticCode` | The author of another Content Mapper that runs the transform of this one under its own `name`, `diagnosticSource` and `toOptionDiagnostics` |
| `@vue/content-mapper/stdio` | `runMapperServer(mapper)`, which serves a `ContentMapper` over stdio as `server.js` does | The process of such a Content Mapper |
| `@vue/content-mapper/typescript` | `loadTypeScript`, `resolveTypeScriptModule`, `resolveTypeScriptPackageJson` | Code that needs the `ts` argument below |

A codegen plugin imports values such as `scriptFeatures` from `@vue/content-mapper`. The Volar
language plugin of the editor, `createVueLanguagePlugin`, is in
[`@vue/language-service`](../language-service).

### `createVueSource`

Reads a Vue file into its IR and script analysis, without any embedded or generated code. It updates
in place when given a new snapshot.

```typescript
import { createIRPipeline, createVueSource } from '@vue/content-mapper';

const pipeline = createIRPipeline(ts, vueCompilerOptions);
const source = createVueSource(ts, vueCompilerOptions, pipeline, fileName, snapshot);
source.ir; // the blocks of the file
source.analysis; // what its script blocks declare
source.update(newSnapshot);
```

`ts` is the TypeScript 7 `typescript/ast` module plus a synchronous `createSourceFile` and
`createSourceFiles`, which parses several files in one request: TypeScript 7 only offers its parser
through its API process. `loadTypeScript` from
`@vue/content-mapper/typescript` builds it from `typescript/sync`, and the mapper and
`@vue/language-server` use that. `snapshot` is a `SourceSnapshot` (`getText`, `getLength`,
`getChangeRange`), which a Volar `IScriptSnapshot` is.

`createIRPipeline` builds the IR of every file by `vueCompilerOptions.format`, with the built-in
compilers and the `ir` exports of `vueCompilerOptions.plugins` ([Plugins](#plugins)). Its `errors`
list the plugins, or the parts of them, that have no effect. A host creates one pipeline per
`contentMappers` entry and gives it only the files of that entry's `extensions`. Nothing in the IR
depends on other entries: like `@vue/compiler-sfc`, a template tag refers to the `<script setup>`
binding of its name whatever it is imported from, and a file's own component name is its file name
without the last extension.

### `parse`

Reads the blocks of Vue SFC source code into a `VueFormatResult`, at the offsets of the source.

```typescript
import { parse } from '@vue/content-mapper';

const result = parse(`
<template>
  <div>{{ msg }}</div>
</template>
<script setup lang="ts">
const msg = 'Hello'
</script>
`);

// result.template: { content, offset, lang, element: { start, end } }
// result.scriptSetup
// result.styles
// result.errors
// result.vapor: whether `<script setup>` or `<template>` has `vapor`
```
