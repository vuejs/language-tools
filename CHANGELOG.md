# Changelog

## Unreleased (4.0)

### Vue language plugins

v4 replaces the `VueLanguagePlugin` API with plugin modules that export one key per mode. This is a clean break, with no adapter for v3 plugins: `version: 4` already rejected every third-party plugin, and their main use, rewriting the generated TypeScript of `script_*` embedded codes, has had no effect since v4 stopped producing that code.

- **breaking:** a plugin module exports `ir` (`formats`, `templateCompilers`, `resolveTemplateCompilerOptions`) instead of a `VueLanguagePlugin` function. A function, an array or an object with `version` fails to load with a message naming the migration. `version`, `name`, `order`, `ctx.modules`, `parseSFC`/`updateSFC`, `compileSFCScript`, `compileSFCStyle`, `compileSFCTemplate` and `updateSFCTemplate` are removed. See [Plugins](packages/language-core/README.md#plugins).
- **breaking:** plugins no longer add or change embedded documents of the language service (`getEmbeddedCodes`, `resolveEmbeddedCode`). The documents, including the one of a `pug` template, are built in. Custom blocks get the language of their own `lang` only.
- **breaking:** a format or template language belongs to the one plugin that provides its key; providing a built-in key or one that another plugin provides is a load error. Formats of plugins are selected by name through the `format` option instead of the first `parseSFC` that returns a result.
- **breaking:** `comments` of the result of a format, and of the IR, is a list of `{ content, offset }` instead of the texts: the `content` between the delimiters of a comment, at its `offset` in the file. A format that gave `comments: [text]` gives `[{ content: text, offset }]`, and its `update` moves the `offset` of the comments behind an edit.
- **breaking:** `createVueLanguagePlugin` and `VueVirtualCode` moved to `@vue/language-service`; `createVuePlugins` is replaced by `createIRPipeline`.
- **breaking:** a template compiler of a plugin, `templateCompilers[lang](source)`, returns only the HTML of the template and its mappings to the source (`TemplateHTML`), and optionally `ignoreError` for compiler errors of the conversion. The host compiles the HTML and maps every location of the AST, errors and warnings to the source once. `VueTemplateCompilerHost` and the `options` and `host` parameters are removed, and `TemplateCompiler` results are `{ ast, addedSuffix? }` instead of a `CodegenResult`.
- **feat:** `@vue/content-mapper` reports plugins that fail to load, and a `format` that nothing provides, as option diagnostics, and includes the `name@version` of each plugin package in its config identity.
- **feat:** the language server creates a project's IR again when one of its plugin files changes.
- **feat:** `@vue/language-plugin-pug` exports `ir.templateCompilers.pug`; `@vue/language-core` is only a type dependency of it.
- **breaking:** `baseParse` of `@vue/language-plugin-pug` (which `volar-service-pug` uses) parses a template whose every line is indented, as Vue does, instead of reporting `unexpected token "indent"`; its mappings, AST lines, error lines and empty line ends are those of the written template.

- **feat:** `@vue/content-mapper` reads a `codegen` export of plugin modules, which contributes to the code it generates through two hooks. `rewrite` edits the user's script code through a writer of each script block, which inserts code before or after a char (`insertBefore` / `insertAfter`) or removes a range (`remove`); edits never conflict with each other or with the mapper's own transforms, and inserts move with the code that the mapper moves. `generate`, which runs after the `rewrite` of every plugin, returns pieces for the slots of the generated code: template context types, props, emits and exposed types of script setup components, native element types, module declarations, named exports and the doc comment of the component. The language server and vue-component-meta never load it. See [Codegen plugins](packages/content-mapper/README.md#codegen-plugins).

Plugins that changed the generated TypeScript move to `codegen`. Each one drops `version`, `name`, `order` and `ctx.modules`, exports `codegen = ctx => ({ rewrite(file, writers) { … }, generate(file) { … } })`, takes its options from its `plugins` entry (`ctx.config`), and walks `file.ir.scriptSetup.ast` with `node.forEachChild` instead of matching generated code:

| Plugin | `codegen` hooks |
|---|---|
| vue-router typed routes | `rewrite`: insert the route name type argument after `useRoute` / `definePage` (a JSDoc cast in JavaScript). `generate`: `templateContext`, `$route`. |
| vue-macros `define-models` / `define-prop` / `define-emit` | `props` / `emits` built from ranges of the member types, so that they stay navigable. Overloads go to `declarations`. |
| vue-macros `export-props` | `rewrite` (remove the `export` modifier) and `props` (`{ x?: typeof x }`). |
| vue-macros `export-expose` | `rewrite` (rewrite the export statements around the names, which stay mapped) and `expose` (`{ b: typeof a }`). |
| vue-macros `export-render` | `rewrite`: remove `export default `, insert `defineRender(` and `)`. |
| vue-macros `define-slots` | `rewrite`: `insertBefore` / `insertAfter` around the type argument of `defineSlots` wrap the shorthand where the mapper moves it. |
| vue-macros `setup-jsdoc` | `exports.docComment`: the range of the JSDoc. |
| ts-macro (`jsx-directive`, `jsx-ref`) | Its Vue adapter turns the `replaceRange` calls into removals and inserts of `rewrite` on `<script>` and `<script setup>`. Inserted code is plain text, so the mapped segments of a `replaceRange` keep only their text. |
| vue-macros `define-props` / `define-props-refs` | No plugin: `macros.defineProps: ['defineProps', '$defineProps', 'definePropsRefs']`. |
| vue-macros `define-options` | Not needed: built in. |
| unplugin-vue-named-export | `exports: { names: [name], default: !removeDefault }`, with the option in the plugin's entry instead of `vueCompilerOptions.namedExport`. |
| vite-vue-internationalization | `declarations` (`$locale`, `$l`, and locale diagnostics as ranges with their own `text` over the locale block) and `templateContext` (`$locale`, `$l`). The global dictionary becomes a type import of a file that its Vite plugin generates. Template `@ts-expect-error` becomes `@vue-expect-error`. |
| vue-remote | `elements` for remote files, and `rewrite` for the `ref(null)` casts. |
| weapp-vite | `elements` when the resolved `lib` is `wevu`. The `<json lang="ts">` block becomes `declarations`, with its imports as ranges of the block. |
| fusion-php | `templateContext`, with the variable names as ranges of the `<php>` block. |
| server-block-nuxt | `declarations`: the content of the block as one range. |

Codegen plugins that ran against earlier v4 alphas see three changes:

- **breaking:** `templateContext` types are spread before the props and emits of the component, so a prop wins over a context key of the same name; they were spread last, and the context key won.
- **breaking:** at one char, the inserts of a plugin's `rewrite` sit outside those of the built-in transforms (`useTemplateRef`, `useCssModule`, `useAttrs`, `useSlots`), so code that wraps those calls wraps the transformed call; the built-in transforms were outermost.
- **breaking:** every slot of `generate` that is not valid throws and names the plugin, failing the transform of the file: an export name that is not an identifier, a doc comment that is not one block comment of a script block, and a slot value that is not an array. They were dropped silently.

Unsupported: wrapping the template (layout slots of dxup), changing the shape of the component (`define-generic` of vue-macros; use `generic="…"`), template expressions in custom blocks, and intersecting a type into the default export.

### Language core

- **breaking:** `@vue/language-core` no longer exports `isFunctionLikeDeclaration` and `isTypeAssertionExpression`; use `ts.isFunctionLikeDeclaration` and `ts.isTypeAssertion` of TS 7.1.
- **breaking:** a `CodePiece` is text or a range of a `CodeSource`, which is the IR (for offsets of the file) or one of its blocks. Pieces with `source: undefined` and file offsets become `{ source: ir, start, end, … }`, and `resolveCodeOffsets` returns `source: ir` for them.

### Content Mapper

- **breaking:** the `vue-tsc` package is removed. Type-check and emit declarations with the `tsc` of TS 7.1 and `@vue/content-mapper` in the `contentMappers` of `tsconfig.json`: `tsc --runExternalCode` (see [Configuration](packages/content-mapper/README.md#configuration)).
- **breaking:** the Content Mapper parses with the TS 7.1 `typescript` package that resolves from the project directory (the directory of the tsconfig, or the working directory for an inferred project), and fails to open a project from which none resolves. The VS Code extension no longer bundles TS 7.1, whose bundled copy could not find its executable.
- **breaking:** an editor other than VS Code has to connect two requests of the Vue language server for renames, `vue/completeRename` and `vue/renameStart`; see the README of `@vue/language-server`. Without them a rename leaves the shorthands of templates (`:count`, `{ count }`) and the hyphenated names of props (`foo-bar="x"`) as they are. The Vue extension for VS Code does it.
- **fix:** a rename of a prop writes its hyphenated uses hyphenated (`foo-bar` becomes `baz-qux`, not `bazQux`), no longer breaks `:foo-bar.camel`, and can start on the name in `defineModel('fooBar')`.
- **feat:** vue-component-meta no longer depends on `@vue/language-core`. It reads the name and the script setup defaults of a component through the checker of TS 7.1, instead of parsing the Vue file again.
- **feat:** vue-component-meta gives the events their description and tags, from the JSDoc of a call signature, a property, or a key of the options of `defineEmits` or `emits`. v3 gave them for the call signatures of generic components only. An event that several signatures declare has the description of each, a line each.
- **change:** vue-component-meta gives the links and tags in the JSDoc of a component as it gives those of its props: `{@link Foo}` reads `Foo`, `{@link https://example.com text}` reads `text (https://example.com)`, and `@param id the id` has the text `id the id`. v3 dropped the name of the link and of the parameter in a component, and kept `{@link Foo}` in a prop.
- **feat:** `vue-component-type-helpers` has `WithFallthrough<T, Attrs>`, which says for a component of a library what its attributes fall through to: `LibButton as WithFallthrough<typeof LibButton, ButtonHTMLAttributes>`. A misspelt prop or listener on it is an error then, and on a component of yours that has it as its root, as `strictTemplates` reported in v3 (#6532).
- **perf:** the content mapper transforms the files of a large project in several processes. From 600 files that wait and 4 processors on it starts itself 2 to 4 more times, for as long as files wait: `tsc` on a project of 1,185 Vue files takes 18.1 s instead of 21.8 s on 4 cores, for 10% more processor time and the same memory at its peak. A smaller project and an edit in an editor are as before (#6534).
- **perf:** the expressions of a template are parsed in one or two requests to the parser process instead of two requests for each expression: on a project of 801 Vue files `tsc` takes about 2 to 3 seconds less of 34, with the same output.
- **perf:** the content mapper keeps what it computed for the 16 files that it was asked for last, instead of for every file: its process takes about 250 MB less of 600 on a project of 801 Vue files. The first edit of another file computes the whole file again, once.
- **fix:** an edit in a template before an element that has both `v-for` and `v-if`, `v-else-if` or `v-else` no longer gives the code after it wrong positions, or "Failed to generate the virtual code: The template does not write the tag" until the next edit.
- **breaking:** a host that passes its own `ts` to `createVueSource` gives it a `createSourceFiles(files)` beside `createSourceFile`, as `loadTypeScript` does. `parseVForAliases` is gone: `vForAliases` of the template scope has its result, and `forEachStyleScopedClassReference` takes the template scope instead of the template.
- **fix:** the parameter of a `defineModel` `default` function can have the name of the runtime `defineProps` binding (`default: (props) => props.n` with `const props = defineProps({ n: Number })`); it was reported as TS2502.
- **fix:** at target 3.6, the instance type of a script setup component with a runtime `defineProps` argument includes its `defineModel` props; they were missing. v3 also missed them.
- **fix:** the instance type of a script setup component, and its emitted declaration, give a prop that has a default without `undefined`, as Vue applies the default: a `withDefaults` default at target 3.6, a props destructure default from target 3.5, and a `defineModel` default. The defaults go to the runtime `props` option that Vue's types read; the `__defaults` option that target 3.6 used is not read by any released Vue. v3 gave them with `undefined` too, except `withDefaults` below target 3.6.
- **fix:** in JavaScript, the props parameter of a `defineModel` `default` function is typed through JSDoc; it was reported as TS8010 (type annotations in a JavaScript file).
- **fix:** in JavaScript, `<script setup generic="T">` has one error, at the attribute, which Vue does not read there. It had about 16, most of them at no place of the file. `<script setup vapor>` for a target before Vue 3.6 has none.
- **fix:** renaming a function, class, enum or destructured prop that an object shorthand in a template expression uses expands the shorthand (`{ format: NEW }`).
- **fix:** a type annotation of a `v-slot` parameter reads the template's bindings as the rest of the template does: `typeof foo` of a ref `foo` is the unwrapped value, not the `Ref`.
- **fix:** renaming a scoped class from its name in a string of `:class` (`:class="'foo'"`, `['foo']`, `{ 'foo': true }`) renames it in the template and the style block; it renamed nothing.
- **fix:** renaming a scoped or CSS module class whose name is not an identifier (`.foo-bar`) renames it in both the template and the style block, from either one; it renamed only the template use, and nothing from the style block.
- **feat:** go to definition, find references and rename link a listener (`@foo-bar`, `@fooBar`) to the event that the component declares by a property: `defineEmits<{ fooBar: [] }>()`, also by an interface in another file, or a key of the `emits` option. Go to definition gave the listener itself, and references stayed in the parent. A rename leaves a listener that is written in kebab case, as it leaves such props. In emitted declaration files, the events of a component are in the order and the quotes that they are written in.
- **feat:** the Vue language server leads a listener to an event that TypeScript links no declaration to: one declared by a call signature of `defineEmits` (`(e: 'fooBar'): void`), by a runtime `defineEmits({ … })`, or in a generic component. It is go to definition only: such an event has no references, and renaming its name leaves the listeners.
- **fix:** find references and go to definition link a template directive (`v-my-dir`) to its key in the Options API `directives` option (`directives: { myDir }`, `{ 'my-dir': … }`). Directives that a spread in the option registers resolve their types but do not link yet.
- **fix:** a template directive resolves in the `directives` option by the keys Vue searches (`'my-dir'`, `myDir`, `MyDir` for `v-my-dir`), including a quoted kebab-case key and an option that is not an object literal (`directives: dirs`); both were reported as unknown directives.
- **fix:** component meta gives the declarations in the source of the props of `defineModel` (its name) and of a runtime `defineProps` in script setup, as it already did for type-based props; they had none.
- **fix:** component meta gives the returned expression as the default of a prop whose default is an arrow function with a block body of a single `return`, as it does for an expression body; it gave the whole function.
- **fix:** component meta gives the default of a prop whose name is quoted in a props destructure (`'foo-bar': fooBar = 1`) or in the `withDefaults` defaults (`{ 'foo-bar': 1 }`); it gave none.
- **fix:** the users of a component whose root is the component itself are checked also when the file refers to itself by a path alias (`import Tree from '@/Tree.vue'`), through a module that exports it again (`import { Tree } from '.'`), or as the value of `<component :is>`. A wrong attribute was accepted, in most of these cases also a wrong declared prop beside it. The import or its path has to have the name of the component; one under another name (`import { Nested } from '.'` in `Tree.vue`) is still not seen.
- **breaking:** a required prop that a tag does not set is an error at that tag, as in v3, also when the attributes of the component fall through to it (the root of the template, or a tag with `v-bind="$attrs"`). The alphas before asked the users of the component for the prop, and reported nothing for a root that may not render (`v-if` without `v-else`), for one of two roots where the other does not need the prop, and for a page that only a router renders (#6527). The users are no longer asked: pass the prop in the component, and declare it there when its value is theirs to give. The `fallthroughRequired` slot of codegen plugins, and `fallthroughNeedsType()` and `fallthroughRequiredType()` of `file.template`, are removed with it.
- **fix:** a generic component that passes its props on with `<Inner v-bind="props" />`, `{ ...props }`, `$props` or `useForwardProps(props)` is no error where `Inner` is such a wrapper too, as in shadcn-vue. The alphas before reported a TS2345 there; 3.4 does not. A required prop that such a component does not pass on is an error in it.
- **fix:** the declaration files of such components are written: the alphas before reported TS2883 or TS7056 for them, or wrote files of over 1 MB; they are 5 to 20 kB now, about 2 kB more for each level, and up to 50 kB where the props are a union. Still an error, as before, where `@vue/shared` is no dependency of the project (with pnpm) and the component binds what `reactiveOmit` or `Omit` makes of its props, or has props of a conditional type.
- **fix:** the declaration file of a generic component has the type argument of `defineProps` as it is written: `defineProps<ComponentProps<typeof Button<T>>>()` still names `Button` there, and follows it when it gets another prop. The props of `Button` were copied into the file, as in 3.4. A hover of `props` shows that type too, in place of `__VLS_Props`.
- **fix:** a prop that such a component does not pass on has its type for the user of every level: `<Outer :label="1" />` is an error where the inner component takes a string. It was `unknown` from the second level on.
- **fix:** in a generic component, a template reads a `<script setup>` variable whose type depends on a type parameter with that type: `const rest = reactiveOmit(props, 'own')` can be bound with `v-bind="rest"` and has its members (`rest.label`), and `const { item } = props` can be passed to a function that takes a `T`. These were TS2698, TS18046 and TS2345 errors, also in v3. A variable of the bare `T` of `generic="T"`, which can be a ref as far as TypeScript knows, is still read as before.
- **fix:** with `noPropertyAccessFromIndexSignature`, a tag that the JSX types of Vue do not list (`<math>`) and a `<slot name="header">` whose name `defineSlots` takes from an index signature are no TS4111 errors. The alphas before reported them; 3.4 does not.
- **fix:** an empty block is no part of the component, as `@vue/compiler-sfc` drops it: beside an empty `<script setup>`, a template that reads a variable of `<script>` is an error, `$style` of an empty `<style module>` too, and an empty `<script lang="ts">` beside a JavaScript `<script setup>` does not make the file TypeScript. A `<script setup>` that holds a comment is not empty. Completion, the outline and added imports still work in an empty one.
- **fix:** of several `<template>`, `<script>` or `<script setup>` blocks the first one is read, as Vue reads it, and the editor reports the others with the message of `@vue/compiler-sfc`. The last `<template>` was read, and nothing was reported.
- **fix:** a wrong value in the `options` of a `contentMappers` entry is reported at its place in the tsconfig, and the rest of the options hold. `"plugins": 5`, `"typesRoot": 1` or `"dataAttributes": [1]` kept the project from opening, and `"macros": { "defineProps": "x" }`, `"optionsWrapper": ["("]`, `"languageFeatures": "no"` and an unknown key of `macros` or `composables` were not reported. In a file comment (`<!-- @vapor "yes" -->`) such a value has no effect.
- **feat:** the editor warns about an option in a file comment that has no effect: a value that the option does not take (`<!-- @vapor "yes" -->`) or that is not JSON (`<!-- @vapor yes -->`), an option that a comment does not set (`@target 3.3`), one that v4 removed (`@strictTemplates true`) and a misspelled one (`@strictCsModules true`). They were ignored without a word. Other comments with `@`, such as `@license MIT` or `@vue-ignore`, have no warning, and `tsc` reports none of them.
- **change:** an unknown option of a `contentMappers` entry that is close to the name of an option is reported with that name (`Did you mean 'strictCssModules'?`).
- **change:** the types of the options say what they take. An editor offers the built-in formats for `format` and the Vue versions for `target` of `RawVueCompilerOptions`; both still take any other string or number. `macros` and `composables` of it need not list every macro and composable. `globalTemplateContext`, which follows from `format: "petite-vue"`, is no longer in it.
- **change:** `resolveVueCompilerOptions` takes the options as a config holds them (`Record<string, unknown>`) and leaves out what is not valid. `MapperOptions` gives `format` and `languageFeatures` no type, as nothing has checked them there.
- **fix:** a codegen plugin that throws for a JavaScript file is reported at the start of that file with its message. It was TS18069 without the reason, and after five such files TypeScript no longer read any Vue file (TS18070). TypeScript treats the error as a syntax error: it reports the type errors of the project once the plugin no longer throws.
- **fix:** `<span v-bind="{ 'data-state': 'open' }">` is no error: an object whose keys match `dataAttributes` is accepted on an element, as `data-state="open"` is. An object that shares no name with the element, such as `{ label: 'Name' }`, still reports.
- **fix:** the completions of a `.ts` file, and of the script of a component, no longer list `__VLS_helpers` where a value is written.
- **fix:** a `key` on a `<slot>` with `defineSlots` is no unknown prop of the slot (#6535).
- **fix:** `const [model, modifiers] = defineModel({ type: … })` gives the prop the type of `model`, not that of the function in `default`, or `any` (#6536).
- **fix:** `$event`, and the parameters of a function, are known in the handler of an event with a dynamic name, `@[name]="save($event)"`.

### Language server

- **breaking:** the `@vue/typescript-plugin` package is removed. The TypeScript 7.1 language server serves Vue files through `@vue/content-mapper` (`initializationOptions: { runExternalCode: true }`), and the Vue language server reads from it.
- **breaking:** the Vue language server no longer provides semantic tokens; TS 7.1 is the only provider. Component tags are colored by the grammar, and a tag that resolves to no component is reported as a diagnostic.
- **breaking:** the language server no longer needs TypeScript 5 or 6: the `--tsdk` parameter, its TypeScript 5/6 check and the `typescript` peer dependency are removed, and `startServer` / `createVueLanguageServicePlugins` take no `ts` argument. The VS Code extension no longer looks for a TypeScript SDK.
- **breaking:** formatting of `.vue` script blocks and template expressions, their folding, selection ranges, outline and JSX closing tags follow TypeScript 7 instead of classic TypeScript. JSX closing tags, folding and selection ranges of script blocks now come from the TypeScript language server, so an editor needs its TypeScript client for them. In the outline, the options of `export default { ... }` are directly in the script block, without a `default` between. JSDoc comment templates in script blocks now come from TS 7.1 only.
- **fix:** Reactivity Visualization resolves the identifiers of a script through the checker of its TS 7.1 project, instead of a classic TypeScript language service that had no default library and resolved no imports, and `@vue/language-server` no longer depends on `laplacenoma`. `counter.n.value` of another `useCounter()` call no longer counts as reading the `n` of `const { n } = useCounter()`, and a call of a variable that holds a named function expression now counts as reading it. While the TypeScript language server has another text of the script, it has no analysis.
- **feat:** a `contentMappers` entry without `extensions` gets the same editor features as one that lists them; it got none, and a warning.
- **fix:** the editor reads each file with the options of the `contentMappers` entry that TypeScript maps it through. With two entries for one extension, such as `docs/` with `format: "vitepress"` and `src/` for components, it read all files with the options of the first.
- **change:** a VitePress page is read with the Markdown parser of VitePress, and its template is what VitePress gives to Vue. A `<script setup>` after an example of code is no longer lost, and code in a `~~~` fence, in a nested fence or in `::: v-pre` is no longer checked. New errors can appear: `{{ }}` in inline code, in indented code and in a fence like `js-vue` is checked, as VitePress compiles it.
- **fix:** in a petite-vue page, a `<script>` of data, such as an import map or JSON, is not checked as code, and the template sees the names of a script without `type="module"`. Of several scripts of a kind the last one is checked, as before; the editor now says so at the others.
- **feat:** hovering a name in the template, or in a `v-bind()` of a style, shows the value that is read there: `(property) count: number` for `const count = ref(0)`, and `string` for a `ref<string>()` inside its `v-if`. The TypeScript language server shows the binding, `const count: Ref<number, number>`, with its documentation, so an editor shows both. The Vue language server says nothing where the two types are the same.
- **perf:** the auto imports that were listed once for a file are listed again without asking the TypeScript language server for a snapshot. Each such snapshot made TypeScript drop the index of its own auto imports, which it builds after an edit, and start it over at the next key: in a project of 8,700 files that was 1.5 to 3.5 s of CPU for each key typed in a template.
- **perf:** the first completion in a template expression of a file lists the values that can be imported without the type of each export, which only tells which exports are components: 3 to 4 s instead of 8 to 9 s in a project of 8,700 files. The components are listed at the first completion of a tag, as before.
- **fix:** the components that can be imported at a tag include generic components (`<script setup generic="T">`). They were missing, as the type of a generic component is a function.
- **perf:** the components that can be imported at a tag are listed without the types of Vue files, functions and types. In a project of 9,000 files, 784 of them `.vue`, the first `<` of a session is answered in 5.9 s instead of 6.8 s, and the first one after another file changed in 3.1 s instead of 4.6 s.

### Language service

- **breaking:** `@vue/language-service` no longer exports the feature workers of Volar.js (`documentFeatureWorker`, `languageFeatureWorker`, `forEachEmbeddedDocument`, `safeCall`), which Volar.js 3 keeps to itself. In a service plugin, `context.getEmbeddedDocument(document)` gives the code of a document with its source and its map, and `getSourceRange`, `getSourcePosition`, `getGeneratedRanges` and `getGeneratedPositions` of `@volar/language-service` map with that.
- **breaking:** `createVueLanguagePlugin(ts, vueCompilerOptions)` has no other arguments: `compilerOptions` had no use left, and Volar.js 3 gives the plugin a file name and a text, so there is no `asFileName` either. A `VueVirtualCode` has a `text` instead of a `snapshot`, and is made anew for each edit. The [migration guide of Volar.js 3](https://github.com/volarjs/volar.js/blob/v3.0.0-alpha.3/MIGRATION-v3.md) says what else a host changes.
- **breaking:** twoslash queries (`// ^?` in script blocks and `<!-- ^? -->` in the template, shown as inlay hints) are removed. TS 7.1 gives no twoslash queries in TypeScript files either, so the same comment would act differently in `.vue` and `.ts` files, and the template form was a convention of this project only; twoslash queries belong to the tools that implement the convention for every language.
- **fix:** dropping a component into the template, or extracting one, adds it to the Options API `components` by inserting the new property after the last one, instead of reprinting the object. The formatting, comments and trailing comma of the object are kept.
- **fix:** `</` after an element without an end tag, such as `<img src="x">`, closes the element around it instead of `img`, in the completion and when it is typed. A component whose name differs from such an element only in case, like `<Input>`, still has an end tag.
- **perf:** completion in a template expression offers, of the exports that can be imported, those that the typed name can still find: a word of them starts with its first letter. In a project with 13,000 exports the answer is 2.5 MB for a typical letter and 7 MB for `s`, instead of 17 MB, most of which the editor read only to drop it.
- **perf:** the first `<` of a session in a large project lists the components of its Vue files while the others are still looked up: after 1.7 s instead of 6.8 s in a project with 784 `.vue` files. A component that is in no Vue file, such as an `export const Foo = defineComponent(…)`, is in the list from the first key that is typed after the lookup ends, about 5.5 s after the `<` there. Where the lookup takes less than half a second, or no component of a Vue file matches what is typed, the list is complete at once, as before.
- **feat:** hovering `@event` on a component, and completing it, shows the documentation that the component gives the event in `defineEmits` or `emits`.
- **fix:** formatting `{{ { a: () => 1 } }}` gave `{{{ a: () => 1 }}}`, which Vue reads as another expression, and `{{ list.map(x=>x) }}` lost the blanks inside its braces.
- **fix:** an HTML page of petite-vue is formatted at the indent of the page, not one level deeper.
- **fix:** in a template expression, completion after a comment lists the names of the template again.

### All packages

- **breaking:** the packages are ES modules only. `require()` of them needs Node.js 20.19, 22.12 or later, which `engines` now declares; on an older Node.js, use `import()`. Of every package but `@vue/content-mapper`, only the entry points listed in `exports` can be imported; a deep import of another file fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- **breaking:** `@vue/language-service` reads its HTML data with the `require` of Node.js, so it runs in Node.js only; elsewhere it throws an error that says so when it first reads the data.
- **perf:** the content mapper and the language server start with the compile cache of Node.js, in the temp directory, as `tsc` does; `NODE_DISABLE_COMPILE_CACHE=1` turns it off. With the cache they start as fast as before the change to ES modules; the first start after an install or update is slower.

### VS Code

- **breaking:** the extension needs VS Code 1.100 or later, the first whose Node.js loads ES modules with `require()`. An older VS Code installs the last version that supports it.
- **fix:** in the `options` of a `contentMappers` entry, the format of a plugin and every Vue version are no longer marked as wrong, and wrong entries of `macros`, `composables`, `plugins`, `optionsWrapper` and the lists of names are.

## 3.4.6 (2027-01-02)

This version checks some components that were not checked before, so `vue-tsc` can report mistakes that it did not see:

- **A missing required prop** is an error for a component with an empty `defineEmits()`, for a generic component with `defineProps({ foo: { type: String, required: true } })`, for a component that is registered by a variable, as in `const components = { Child }`, and for a component with a `name` that uses itself by the name of its file.
- **Props and events of a `<script>` beside `<script setup>`** are part of the component now.
- **Listeners** of `@vue:mounted` and the other `@vue:` events on native elements are checked. With `strictTemplates`, a listener is an error on a component with an empty `defineEmits()`.
- **The type of a `v-model`** is checked for a `defineModel()` with a `type` whose result is not kept in a variable.
- **An unused slot prop** that has the name of a variable of the component is reported with `noUnusedLocals`.
- **Syntax errors** in the type argument of a macro, and a missing `;` after `export default { … }`, are reported. So is a `{`, a backtick or a `/*` that is still open at the end of a script.
- **With `declaration`**, an error that prevents the `.d.ts` file of a component is reported. Before, `vue-tsc` could leave the file out and say nothing.
- **With `-b`, `--incremental` or `--watch`**, an unused import at the start of a script is reported again (#6569).
- **With both `strictTemplates` and `fallthroughAttributes`**, false TS7022 errors are gone. They had turned the component into `any`, so the tags that use it are checked now.

If the `props` of a `<script>` beside `<script setup>` use the type of the same component, TypeScript can report TS7022, as it does for a component with a `<script>` alone. It goes away when the prop has an `interface` as its type, with the component inside it: `interface Parent { self?: InstanceType<typeof Own> }`.

When you update from 3.4.4 or older, two things of 3.4.5 still apply:

- **prettier-plugin-organize-imports** does not organize the imports of `.vue` files, and gives no message, until [its fix](https://github.com/simonhaenisch/prettier-plugin-organize-imports/pull/165) is released. Stay on 3.4.4 if you need it for `.vue` files.
- **npm** can refuse to install `vue-tsc` next to rolldown-plugin-dts or vue-sfc-transformer (`ERESOLVE`), until their fixes are released ([rolldown-plugin-dts#429](https://github.com/sxzz/rolldown-plugin-dts/pull/429), [vue-sfc-transformer#396](https://github.com/nuxt-contrib/vue-sfc-transformer/pull/396)). They work: use `npm install --legacy-peer-deps`.

### component-meta

- **fix:** return the description and the tags of events (#6568) ([3977f36](https://github.com/vuejs/language-tools/commit/3977f3600cb0b9ae92c5d36abc16eb24a8cc967d))
- **fix:** list the props that only some members of a union have (#6579) ([5b1aedf](https://github.com/vuejs/language-tools/commit/5b1aedf1a3fa05ef0c6727d35947d7fe132fe2e9), [2b79ca6](https://github.com/vuejs/language-tools/commit/2b79ca6b9d55f4d0c8db9be9ed82b1f518ef5019))
- **fix:** read the default of a prop or a model whose name is quoted (#6565) ([78e4299](https://github.com/vuejs/language-tools/commit/78e4299f5773d7079898fe3c835fca82503f9c27))
- **fix:** show `string & {}` as it is in the schema, not as an object (#6559) ([7e80d4d](https://github.com/vuejs/language-tools/commit/7e80d4d0a80b03762beffdc300e7499191cd8c9e))
- **fix:** give a registered component its own name, description, defaults and event documentation, not those of its parent ([9b327c7](https://github.com/vuejs/language-tools/commit/9b327c721b7c6255ae41c30cbf58e8053a7b0202))

### language-core

- **fix:** work with TypeScript 5.0 to 5.4 again: `vue-tsc` ended with `isSatisfiesExpression is not defined`, or reported one error for each file ([bd9d793](https://github.com/vuejs/language-tools/commit/bd9d79349c30cc1e5042dcfc482c72a9642ca36f), [d4d4778](https://github.com/vuejs/language-tools/commit/d4d47787b09f993b108b749e44043b3b40244088), [3b04806](https://github.com/vuejs/language-tools/commit/3b04806a307f9bb9c50622827a3b4e14b9a6c573), [85d09d2](https://github.com/vuejs/language-tools/commit/85d09d23fed1ac4718fe2e78dd0f344985802aba))
- **fix:** work with Vue 3.6, which no longer exports `Namespaces` from `@vue/compiler-dom` (#6562) ([b50765e](https://github.com/vuejs/language-tools/commit/b50765ee3af006518a57de5395b5802d3910e61a))
- **fix:** report a missing required prop of a component with `defineEmits()` or with a generic event signature ([558106e](https://github.com/vuejs/language-tools/commit/558106e89a2b9a2bb107bccbd72d4cab4ef82580))
- **fix:** report a missing required prop of a generic component that declares its props by an object ([8c72e12](https://github.com/vuejs/language-tools/commit/8c72e12f57339028192fed204f097d8e63a66c9b))
- **fix:** give a component the props and events of the `<script>` beside its `<script setup>` (#6570) ([5776f71](https://github.com/vuejs/language-tools/commit/5776f7165f99f5e110cd6fe85a9f27a259951d88), [1189567](https://github.com/vuejs/language-tools/commit/1189567108d94037b9d9f80bbb2c45da78e17650), [cb5b400](https://github.com/vuejs/language-tools/commit/cb5b400f76ff5337169c49fa6ee0ad6995d1a110), [3bb974a](https://github.com/vuejs/language-tools/commit/3bb974ae295ab23907a948b7885f3289458564f8))
- **fix:** know the components and directives that `<script>` registers by a variable, a spread or a function (#6572) ([aff8f07](https://github.com/vuejs/language-tools/commit/aff8f07351a451722908dd370918a8ecd60f1285))
- **fix:** let a component with a `name` use itself by the name of its file ([fec88c7](https://github.com/vuejs/language-tools/commit/fec88c755894dd998fbccf52d739e7c9c7c9f94f), [62e5db1](https://github.com/vuejs/language-tools/commit/62e5db1c6e2a69ea4f195c309844f48d22b5f0e9), [56bfa7f](https://github.com/vuejs/language-tools/commit/56bfa7f91f63150d8a9f7ac71d4456a552b7859c))
- **fix:** accept `satisfies` and `as` on `defineComponent()` and on the options of a component ([1d89eba](https://github.com/vuejs/language-tools/commit/1d89ebac99524bc31229d3faa332181fe6406386), [d15017d](https://github.com/vuejs/language-tools/commit/d15017df75d1536c3d2dd9143aa8ad2239136644))
- **fix:** read `defineOptions` with `as`, `satisfies` or an alias, and accept macros that `<script>` imports (#6571) ([141d78f](https://github.com/vuejs/language-tools/commit/141d78ff1b1e030a6bd41e9e64dbfa9da861df9d))
- **fix:** accept `declare` statements in a generic `<script setup>`, and in one beside a `<script>` (#6574) ([8c1ca41](https://github.com/vuejs/language-tools/commit/8c1ca417d2cf8df45111d85e76aa4874c056eec8), [22fc798](https://github.com/vuejs/language-tools/commit/22fc79892f72a2a2a321b2385993d9694f0adabd))
- **fix:** accept `const { a } = withDefaults(defineProps<…>(), { … })` (#6585) ([b935411](https://github.com/vuejs/language-tools/commit/b93541111146c7f6410eb8576b25355b48c32dd0))
- **fix:** accept an attribute without a value, as in `<Comp title />`, for a string prop and on native elements (#6563) ([e7deb14](https://github.com/vuejs/language-tools/commit/e7deb147eb05b503816c35feb8ce9f882617d5d1), [6543415](https://github.com/vuejs/language-tools/commit/6543415a348c1dfc63b7dbee86adeb31d2ed1bc5), [45b2cb4](https://github.com/vuejs/language-tools/commit/45b2cb406095967820cf299f2cf86a4372db2531))
- **fix:** accept `v-model` modifiers that a component does not declare, and `.trim` and `.number` on any `v-model` (#6554) ([edaf232](https://github.com/vuejs/language-tools/commit/edaf23298e5baeb22d158cc3ce7d9bc829bf15c8), [0805a7c](https://github.com/vuejs/language-tools/commit/0805a7c112ebb98eb5294184517e5c1168c22617))
- **fix:** give a `defineModel` with a `get` option the type of its `type` option, and keep the type `Date` (#6555) ([dfce88e](https://github.com/vuejs/language-tools/commit/dfce88eb4e58dc4b4c72a9d98978ed224068f4d9), [b44fe3d](https://github.com/vuejs/language-tools/commit/b44fe3d462e22a1fe55d6eb3516d75b6e4bda4de))
- **fix:** report a wrong `defineModel` default that is written as a method ([ba36c08](https://github.com/vuejs/language-tools/commit/ba36c08e9e4a61ed094f60a5185c06a624e6d070))
- **fix:** accept `class`, `style` or listeners alone on a functional component with optional props (#6578) ([4e5beed](https://github.com/vuejs/language-tools/commit/4e5beed0c88fd9cee77a372dad8045976bd8b3eb))
- **fix:** type the `@vue:mounted` events of native elements and functional components (#6581) ([e8a92ff](https://github.com/vuejs/language-tools/commit/e8a92ff55a5b30ef0ea24d0c350abb1bb31ec582))
- **fix:** with `fallthroughAttributes`, accept the attributes of every component that the root may be, and do not take a declared prop from the root (#6582) ([6adf313](https://github.com/vuejs/language-tools/commit/6adf313dbad430551b8e3b025c91cf9fa7078f6d), [d3e2cf1](https://github.com/vuejs/language-tools/commit/d3e2cf1cdc1ed6261185103c983c3537475d1dbc))
- **fix:** no false "Duplicate slot names" for slots with `v-if` or `v-for` (#6584) ([f01e7f6](https://github.com/vuejs/language-tools/commit/f01e7f661d4e3f708debcb274918771fd7ae964a))
- **fix:** read computed keys and object defaults in a destructured `v-for`, as in `{ [key]: value, options = { a: 1 } }` (#6589) ([58bbd57](https://github.com/vuejs/language-tools/commit/58bbd57182ee74db0623a783e5091df34e669f90))
- **fix:** infer the slot props of a component that passes its slot on to itself, and give slot parameters the types that they are written with (#6573, #6548) ([4688c3f](https://github.com/vuejs/language-tools/commit/4688c3fab6ce41a23b5cf094841e39c7bc17dea7), [831bbef](https://github.com/vuejs/language-tools/commit/831bbefbb8773266d4e5c7fea2f7b5d97da4f2dd), [1544110](https://github.com/vuejs/language-tools/commit/154411011b5f50a77d828a0d6e561b0e0d4844d5))
- **fix:** report an unused slot prop that has the name of a variable ([bb6ebe0](https://github.com/vuejs/language-tools/commit/bb6ebe0b283494fe49b6e6de1cfbd38541cf0930))
- **fix:** complete slot names such as `#my-slot` without quotes ([72f0c87](https://github.com/vuejs/language-tools/commit/72f0c879c8e07853c3d530699856456721c16481))
- **fix:** rename and find the props of `defineProps(['foo'])` in the component and in its parents ([6028299](https://github.com/vuejs/language-tools/commit/602829971c3d247bca7a3d4827fcb404d47f8de1))
- **fix:** rename a class of a CSS module in all selectors of its style ([2558844](https://github.com/vuejs/language-tools/commit/25588446096f8e1d4d2afc8ad743b91fa848fdd2))
- **fix:** find class names that have escapes or letters outside of ASCII, or that stand on several lines or after a character reference in `class` (#6587) ([8f0c8ab](https://github.com/vuejs/language-tools/commit/8f0c8ab063687b7ae5d42a835e5c73e46344f76b), [43cb22e](https://github.com/vuejs/language-tools/commit/43cb22e2bb8696ffc3a3fb91fcd4bd9aaadd34d0), [5785dc1](https://github.com/vuejs/language-tools/commit/5785dc18de62880036f574a556161da5510fc1f5))
- **fix:** read character references such as `&amp;` in plain attributes (#6580) ([32c9493](https://github.com/vuejs/language-tools/commit/32c94934989ba83e65a07e8e504985e184b83055))
- **fix:** accept names with `'`, `\`, quotes, Unicode escapes or letters outside of ASCII, such as `:größe` ([82d0571](https://github.com/vuejs/language-tools/commit/82d057102cb2ecfb02ba6a00cd249dd1de014af8), [6021153](https://github.com/vuejs/language-tools/commit/6021153dbc36ce9e2c15c9cd10dfc67520adeb24), [48e7a66](https://github.com/vuejs/language-tools/commit/48e7a661af1d5e3a7498efeb283b2a55b4dde604), [557acdc](https://github.com/vuejs/language-tools/commit/557acdc7637fc82a5c5cd41a2f04472a1cd1af11), [43e1430](https://github.com/vuejs/language-tools/commit/43e14300f927c3b34fa3fb91f3473e37a112d274), [5b77c98](https://github.com/vuejs/language-tools/commit/5b77c98a2220a3b238a1da5847dd7270125c038d))
- **fix:** report the syntax errors that got lost, as at the end of a macro's type argument, a missing `;` after `export default`, or a `}` too many ([9e32012](https://github.com/vuejs/language-tools/commit/9e3201227ceb7c1a5f09111c5765b78bc075d8d0), [720f6e1](https://github.com/vuejs/language-tools/commit/720f6e11c710980af78c35bddf48961428c932d0), [4754ba9](https://github.com/vuejs/language-tools/commit/4754ba9648bc2a77e4eb731bc6b7525db375814c), [8ae04f8](https://github.com/vuejs/language-tools/commit/8ae04f805e128df0066ef53ab53f4b4e22fd2b8f), [f7c7c60](https://github.com/vuejs/language-tools/commit/f7c7c600812e9d96d1a44ee144280f83afbd84ec))
- **fix:** report a syntax error in a default of destructured props once, not four times ([5871865](https://github.com/vuejs/language-tools/commit/5871865bf0b99788fe63cd36d7f738cad67872fe))
- **fix:** "Go to Definition" works on an import of the file itself and on a tag of the component itself ([f5b8555](https://github.com/vuejs/language-tools/commit/f5b8555d00ef2afb0ae5a1cca4f3fa9ab858383f))
- **fix:** in a VitePress page, tell code and tags apart by what starts first, and read `<me@example.com>` as text (#6577, #6564) ([71136a8](https://github.com/vuejs/language-tools/commit/71136a806e151587abb0c80c3e9be85034570e2b), [10b6663](https://github.com/vuejs/language-tools/commit/10b66635e746b006a6155e2c18143343fd9348a1), [a6d4563](https://github.com/vuejs/language-tools/commit/a6d456360a7f76b20341b655bfdd0dab3eddd8bd))
- **fix:** take only real array indexes as such in the internal reactive arrays (#6583) ([e89dfaf](https://github.com/vuejs/language-tools/commit/e89dfafcda8c0a001f56c944dbf4df5039e5f1b2))
- **perf:** keep less memory for the positions of the generated code (#6553) ([e35dc14](https://github.com/vuejs/language-tools/commit/e35dc14c29a8d4f93cc74fcd8447de060bffa416))

### language-server

- **fix:** answer with a TypeScript before 5.3 in `--tsdk` ([b357a90](https://github.com/vuejs/language-tools/commit/b357a9061094bdf1928ea214fcaa84b6a2890443))

### language-service

- **fix:** an edit during a request no longer moves the answer to other words ([4cfa683](https://github.com/vuejs/language-tools/commit/4cfa683af7e67cfe37b64e23dc9480466235c226))
- **fix:** complete a component to import at a tag in kebab case: `<user-m` finds `UserMenu.vue` ([be5fec7](https://github.com/vuejs/language-tools/commit/be5fec7b4611ea31dcf9184fc8f13c2e6bf4a6c7))
- **fix:** complete a component that is imported as a type, or not registered, without a second import ([a004190](https://github.com/vuejs/language-tools/commit/a004190424caa8d5a28c2013bf6ceb428fccdd82))
- **fix:** drop a component into the template without a second import, and only with a name that is valid ([e1d8a73](https://github.com/vuejs/language-tools/commit/e1d8a730c6462892b4c49da10d4e17d4a7448880), [2c1ec12](https://github.com/vuejs/language-tools/commit/2c1ec123ec6fb533c1fb27a1c400a471f2966b48))
- **fix:** complete props and events in the case that the file has for them: `aria-label`, `#my-slot` or `<svg viewBox>` no longer count as props (#6591) ([3681b82](https://github.com/vuejs/language-tools/commit/3681b82ccc0e7434f835ac1ccb7ab870235568a3))
- **fix:** write `<Button />` and not `<button />` for a component that has the name of an element ([8106131](https://github.com/vuejs/language-tools/commit/810613166b0434d07f928bd42a67901d3069bd24))
- **fix:** show the component and not the HTML element in the hover of `<Button>`, and the documentation of `v-if`, `v-model` and the other directives again ([8450015](https://github.com/vuejs/language-tools/commit/8450015e2093c8f388f1fd11883e99c750facd8e), [6944cd8](https://github.com/vuejs/language-tools/commit/6944cd81a4db6541a57cb8a87a7daca238ea97e0))
- **fix:** keep colors, highlights and hints at the right words when the file is edited while the server works ([df4760e](https://github.com/vuejs/language-tools/commit/df4760e5b7e707138b81933b7b9e60c485ae5406), [71d4251](https://github.com/vuejs/language-tools/commit/71d4251afaf4063f0b2761392e8d51573ea434d6))
- **fix:** link the class names of a template by the options of the comments in its file ([90686b1](https://github.com/vuejs/language-tools/commit/90686b1ddc43dab42d1d8aa03a4a8324285edefc))
- **perf:** complete without delay after a very long word, such as an inlined image ([1637986](https://github.com/vuejs/language-tools/commit/16379862adce6e6c38006b8d3568ac1923961cd2))

### tsc

- **fix:** with `-b`, `--incremental` and `--watch`, report an error in the first statement of a script, and do not end with an exception at an error that belongs to no file (#6569) ([4cfa683](https://github.com/vuejs/language-tools/commit/4cfa683af7e67cfe37b64e23dc9480466235c226))
- **fix:** with `declaration`, report every error that prevents a `.d.ts` file ([4cfa683](https://github.com/vuejs/language-tools/commit/4cfa683af7e67cfe37b64e23dc9480466235c226))

### typescript-plugin

- **fix:** list a component to import once, and not by a name that the file or no tag can have ([223d71f](https://github.com/vuejs/language-tools/commit/223d71fb22ef1f9fee222395fba1e835fdc7754f), [2d40f29](https://github.com/vuejs/language-tools/commit/2d40f299986aa3176c9d705eed6d7e5fe4ad6b67), [1d5be7d](https://github.com/vuejs/language-tools/commit/1d5be7d3a1b1a723bc952390f7e47467b34a4cf7))
- **fix:** extract `v-model="count!"` and `count!++` as a model of the new component ([0bcf8e3](https://github.com/vuejs/language-tools/commit/0bcf8e3c409e4a7e2fc246c3b5aeeeb9b1e1987c))
- **fix:** no crash while the registration of a component refers to itself ([49dc79f](https://github.com/vuejs/language-tools/commit/49dc79ff14408dc6dc6749e63431b192133550f8))

### vscode

- **fix:** leave `/index` out of an added import when a component has the name of its folder ([ca11381](https://github.com/vuejs/language-tools/commit/ca113811d079e0895bdc5e946bb70736a009218e))
- **perf:** about 30 MB less memory in the second TypeScript server of VS Code ([a6efce7](https://github.com/vuejs/language-tools/commit/a6efce711b27f1ca2a48aca9903784b127428bf8))

Contributors: @johnsoncodehk, @kami-io, @samiashi, @ondrhn, @vishit18, @daTuzzo, @Ibrahem-al, @xcscxr, @404rez, @prem22k, @Farenfv, @manisharai01, @Mort1d, @bflykky, @dielenol, @XMbht, @baimocn

## 3.4.5 (2026-12-26)

This version moves from Volar.js 2.4 to 2.5 (#6537). With the VS Code extension or `vue-tsc` alone, there is nothing to change. Some tools that build on our packages need an update:

- **prettier-plugin-organize-imports** does not organize the imports of `.vue` files with this version, and gives no message. The fix is in [simonhaenisch/prettier-plugin-organize-imports#165](https://github.com/simonhaenisch/prettier-plugin-organize-imports/pull/165). Until it is released, stay on `vue-tsc` 3.4.4 if you use the plugin for `.vue` files.
- **npm** can refuse to install `vue-tsc` next to rolldown-plugin-dts, vue-sfc-transformer or `@voidzero-dev/vite-plus-core` (`ERESOLVE`), because they ask for `@volar/typescript` 2.4. They work with 2.5: use `npm install --legacy-peer-deps`, or stay on 3.4.4, until they allow it ([rolldown-plugin-dts#429](https://github.com/sxzz/rolldown-plugin-dts/pull/429), [vue-sfc-transformer#396](https://github.com/nuxt-contrib/vue-sfc-transformer/pull/396)).
- **Online editors and servers with `@vue/language-service`** have to update `@volar/language-service`, `@volar/monaco` or `@volar/language-server` to 2.5 together with it.
- **Your own Vue language plugin**: `getLanguageId` does not get the real file name any more, use `isValidFile` for that. Add `requiredCompilerOptions` (it can be empty) to let projects share the code of their common files.

The details and the code to change are in #6537.

### component-meta

- **fix:** find the name of a component in `<script setup>` (#6525) ([7c8b72a](https://github.com/vuejs/language-tools/commit/7c8b72a294b668f82ec1da319faa7de521122d97))
- **fix:** show the function as the default of a prop of `type: Function`, and the schema of an event with a union of tuples ([742eac8](https://github.com/vuejs/language-tools/commit/742eac8bdf50c5f86c2f5f5c074ec1c681b66c51))

### language-core

- **fix:** a generic component with a required slot can be passed to `h()`, `components` or a route ([74a60de](https://github.com/vuejs/language-tools/commit/74a60de1bb6ffee2960f4cbe1cfb1e3cd1a58a15))
- **fix:** read `v-for` and an inline `style` with character references such as `&quot;` as Vue does ([e09e11f](https://github.com/vuejs/language-tools/commit/e09e11f4f65e02f66fc0de4dea77569da3f6b560), [d478e22](https://github.com/vuejs/language-tools/commit/d478e2296485624209f01ca1ec2bc8c12257528b), [ae7d4f9](https://github.com/vuejs/language-tools/commit/ae7d4f9649e40ccb62c069a43a4867f9f3997db2))
- **fix:** give the update event of `defineModel` the type that the component writes (#6526) ([f24b9a7](https://github.com/vuejs/language-tools/commit/f24b9a749742c045e5a403dcfa73b61624acad10))
- **fix:** accept `undefined` from the update event of a `defineModel` with a function type ([3837de7](https://github.com/vuejs/language-tools/commit/3837de79cffd97a2e3edc6ff167dcead6585325b))
- **fix:** infer the prop type of a destructured `defineModel` with runtime options (#6536) ([3851aaf](https://github.com/vuejs/language-tools/commit/3851aafebfe24472158c5fe1d7a3fb6326ba9321))
- **fix:** accept a `key` on a `<slot>` with `defineSlots` (#6535) ([bc65bc8](https://github.com/vuejs/language-tools/commit/bc65bc8ccef62fcdacde2942445a43c32d5df985))
- **fix:** know `$event` in the handler of an event with a dynamic name ([8342d39](https://github.com/vuejs/language-tools/commit/8342d395428ccff815675246cb965614ff271164))
- **fix:** give the template refs of a page without `lang="ts"` their element type with TypeScript 7, instead of `any` ([a50fc23](https://github.com/vuejs/language-tools/commit/a50fc23ee1f6181416f6d675b5b315d14b089c93))
- **fix:** take the name of a component from `defineOptions` before that of `<script>` ([bdb3d18](https://github.com/vuejs/language-tools/commit/bdb3d18ec67120570b7b497675bb7ff98efa7042))
- **fix:** take class names from the selectors of a style only, so that `url(./x.png)` gives no class `png` ([fce1050](https://github.com/vuejs/language-tools/commit/fce10503850d83159f100d669cf8ed7b0a2a4921))
- **fix:** in a VitePress page, do not read code that is only shown, such as a `~~~` block, as part of the page ([4cc9695](https://github.com/vuejs/language-tools/commit/4cc96958b12c0e0c2f49c88c91ecb02ce3dfed41))
- **fix:** find the types of the template in a document that is not on disk ([5a83d55](https://github.com/vuejs/language-tools/commit/5a83d553e193a743a704f9076a2a6e9f4837149a))
- **fix:** give the same code after an edit as after opening the file again: a quote typed in an attribute, the end tag of a block, the `lang` of `<template>`, the order of the bindings ([a2f1bf5](https://github.com/vuejs/language-tools/commit/a2f1bf50c6ccdc12b029995deffeec1f55f9d1c4), [a91aa73](https://github.com/vuejs/language-tools/commit/a91aa7342c5d179b1fbe93bdbffabee426939bf0), [ae02266](https://github.com/vuejs/language-tools/commit/ae022666ee190e570aecf4ec9d82348b393e0675), [44c8a7b](https://github.com/vuejs/language-tools/commit/44c8a7bc7662cbffaa5fd1a57f4ec697407c6e55))
- **fix:** do not share the code of a file between projects whose Vue plugins or plugin options differ, or after its language changed ([30002d8](https://github.com/vuejs/language-tools/commit/30002d8a744f575414b307fefb695a7764a1c9a9), [c9fd217](https://github.com/vuejs/language-tools/commit/c9fd2176393e7cbe284e4fba92713dc5dbfdbabd))
- **perf:** generate the code of a template once instead of twice for most files and edits ([2e1a6bb](https://github.com/vuejs/language-tools/commit/2e1a6bba87027c8c5cd7978421ec04c4c90539f0), [8d70da3](https://github.com/vuejs/language-tools/commit/8d70da3c6dc29dd63747a9dfb88900cb5765686d))

### language-server

- **fix:** an exception in one request no longer ends the server ([deb0f00](https://github.com/vuejs/language-tools/commit/deb0f001abf0d6b019b3f6376aef4f9aca1049da))

### language-service

- **fix:** "Format Document" no longer changes what the code means: it keeps strings, comments and line breaks in `{{ }}`, character references, `:[a+b]`, attribute values without quotes, and `{{ { a: () => 1 } }}` ([0e7db22](https://github.com/vuejs/language-tools/commit/0e7db2293b0d4479332940f0b0458fc4035afdce), [8bb7ffb](https://github.com/vuejs/language-tools/commit/8bb7ffbfa9a2420640a90ec70628ddfdc76cd395), [6a2bcf9](https://github.com/vuejs/language-tools/commit/6a2bcf949c65e39d490b19fb1d08b5f98960c4af), [8823f68](https://github.com/vuejs/language-tools/commit/8823f68875792f4cc1428123a5e6d2c5807b45c2))
- **fix:** "Format Document" no longer deletes text of a VitePress page or changes the indentation of its Markdown ([deb0f00](https://github.com/vuejs/language-tools/commit/deb0f001abf0d6b019b3f6376aef4f9aca1049da), [2f02d50](https://github.com/vuejs/language-tools/commit/2f02d50d28e8cd00eb1eb57fa20af2ab0d049729))
- **fix:** "Format Document" formats the rest of a template after an unclosed `{{` (#6537) ([eb0fe7b](https://github.com/vuejs/language-tools/commit/eb0fe7b907430f038b3ce0850174ecaf118a6a84))

### tsc

- **perf:** `vue-tsc` needs less memory: 727 MB instead of 972 MB for a project with 300 components (#6524) ([59d40e9](https://github.com/vuejs/language-tools/commit/59d40e9e866504e2266808092b7d5372d13b4cae))

### typescript-plugin

- **perf:** the TS server needs less memory, as it keeps the generated code of a component only while its file is open: 750 MB instead of 1 GB in a project with 300 components (#6537) ([eb0fe7b](https://github.com/vuejs/language-tools/commit/eb0fe7b907430f038b3ce0850174ecaf118a6a84))
- **fix:** offer the variables of `<script setup>`, of a `v-for` and the globals where an expression of the template starts, as in `{{ | }}` or `count + |` ([1d1a858](https://github.com/vuejs/language-tools/commit/1d1a8586ca3aa36a6acaa07f5e0e13455dab8e10))
- **fix:** name the auto import of a component after its file with TypeScript 7.1 ([db3e632](https://github.com/vuejs/language-tools/commit/db3e632871a84e934ed303ed9aa684332482f9d2))

### vscode

- **fix:** highlight statements such as `if` and `const` in an event handler, and custom blocks with a `lang`; a one-line `@apply` no longer breaks the colors of the blocks below (#6540) ([fd3028a](https://github.com/vuejs/language-tools/commit/fd3028a7d64a77ff2266037112d99ff26ba0ceed))
- **fix:** complete the HTML and CSS custom data that other extensions contribute (volarjs/services#88) ([8714520](https://github.com/vuejs/language-tools/commit/87145201c26c55ef16687db70c80c563639984d5))
- **fix:** keep the form of the imports in a file that imports a `.vue` file, so that a quick fix adds `./utils` and not `./utils.js` ([ed2f5fd](https://github.com/vuejs/language-tools/commit/ed2f5fd0aa0370c2e633adc2b0b3900fedcad46a))
- **fix:** a syntax error inside of `<pre>` no longer changes how the blanks of every later template are read (Vue compiler 3.5.48) ([a0a2c71](https://github.com/vuejs/language-tools/commit/a0a2c71192cc360e3527f3b80b9c40c81aa8f221))
- **fix:** do not mark `"target": 3.4` of `vueCompilerOptions` as wrong ([5ea18d4](https://github.com/vuejs/language-tools/commit/5ea18d4a73ec44a55a682c5eebdefe2e7fb0628f))
- **fix:** translate the description of `vue.syntaxHighlightingOnly` ([7a1edb4](https://github.com/vuejs/language-tools/commit/7a1edb41bb1cedccaf0fdc89abcf4f6dfe1e55d7))

Contributors: @johnsoncodehk, @dielenol, @ethanstoner

## 3.4.4 (2026-12-20)

### component-meta

- **fix:** resolve shorthand properties in the defaults of `withDefaults` (#6522) ([5f6cab1](https://github.com/vuejs/language-tools/commit/5f6cab1d07f96051d9e42415c734662101214a1e))
- **fix:** camelize `defineModel` names when resolving their defaults (#6516) ([f0c67f6](https://github.com/vuejs/language-tools/commit/f0c67f61a5c84571a0344607499c0f2a661bee82))
- **fix:** unescape prop names starting with `__` (#6507) ([6918053](https://github.com/vuejs/language-tools/commit/6918053b520e8e271268359e7906e7ce22505947))
- **fix:** list every parameter in the schema of a callback prop, not the type arguments of the first one ([16510be](https://github.com/vuejs/language-tools/commit/16510bef600acee61664ded27774bf2e93fe6dd9))
- **fix:** apply changed options on `reload()`, as a new checker would ([6020630](https://github.com/vuejs/language-tools/commit/6020630f9e120176db061d38279f52cb779a31a6))
- **fix:** read components that are re-exported, declared in `.d.ts` files or exported as functions ([5737a1a](https://github.com/vuejs/language-tools/commit/5737a1a898b77f51b0834615dbe1c0c298c2696e))

### language-core

- **fix:** treat a static `is` and `<Component>` as the dynamic component, so `<component is="span">` is no longer an error with `strictTemplates` ([c26f78e](https://github.com/vuejs/language-tools/commit/c26f78e102ed500656248af1e772c94322edd538))
- **fix:** decode character references in template expressions, so `:title="a &gt; 0"` is no longer a syntax error ([a77c8bf](https://github.com/vuejs/language-tools/commit/a77c8bf8c3cf5fd13b8ae7f744e5cceea8977c03))
- **fix:** keep the project's `experimentalModelPropName` rules in an SFC with comment options ([0e0ff77](https://github.com/vuejs/language-tools/commit/0e0ff77a31c4e6fdd0025a3cd043c39b09687ef9))
- **fix:** report an exception of the SFC parser, such as one for `v-.a` while it is typed, as a parse error instead of keeping the code from before the edit ([080dbc7](https://github.com/vuejs/language-tools/commit/080dbc7fe886b1a2231956e4013ecae3e3417950))
- **fix:** give the template of a VitePress page the range of the page, so template features such as hover and completion work in `.md` files ([f423690](https://github.com/vuejs/language-tools/commit/f423690da252183883ee9839812a324a6afd312f))
- **fix:** keep the SFC diagnostics of a VitePress page ([783081e](https://github.com/vuejs/language-tools/commit/783081e9bbecb240a4c8c63b6266d8f6b6c2c2bc))
- **fix:** let `Object.keys`, a spread or `JSON.stringify` read `ir.styles` and `ir.customBlocks` in a language plugin ([224a56e](https://github.com/vuejs/language-tools/commit/224a56e62b512e8ee6ebc55aacb494a1662be920))
- **fix:** stop keeping every earlier version of the generated code in memory, which made a long-lived checker such as `vue-component-meta` grow with each edit ([982808d](https://github.com/vuejs/language-tools/commit/982808d0fd351cb5e03bae506847005f5a1604da))
- **perf:** list only the pending names for auto import at the end of each template scope, instead of every name read so far ([cc7397c](https://github.com/vuejs/language-tools/commit/cc7397cae8df4bd6e76ddf36477278ff9257a8b8))

### language-server

- **fix:** watch files again, so edits of a tsconfig, such as `vueCompilerOptions` or a changed `extends`, reach the server without a restart ([7cb5e42](https://github.com/vuejs/language-tools/commit/7cb5e426f56e92a7a29aa2ea5e538af0a878d040))
- **fix:** ask tsserver again for the project of a file it had none for, instead of keeping the default options until a restart ([fc163d8](https://github.com/vuejs/language-tools/commit/fc163d861e32e8796c96bd841da48aa3a6b5a32e))

### language-service

- **fix:** pass the auto-import items to the template completion as one list, which crashed completion in large projects (#6515) ([2ba343e](https://github.com/vuejs/language-tools/commit/2ba343ed95e5cc2cbf5c7542ba112bdc3d66138a))
- **fix:** close the element around a void element on `</`, instead of offering `/img` ([d182df1](https://github.com/vuejs/language-tools/commit/d182df14b8deb924c339eef3d922badc0b2dcbac))

### typescript-plugin

- **fix:** do not take instance properties such as `$attrs` as props, and take a `v-model` in the selection as a model, when extracting a component ([58c59cc](https://github.com/vuejs/language-tools/commit/58c59cc25d138344ea08d70373c12305a13d69c1))
- **fix:** find the props to extract from setup bindings and the variables of the template ([3df8b61](https://github.com/vuejs/language-tools/commit/3df8b6132d4260e7b808411662867647a5699f2f))
- **fix:** keep the `="fooBar"` of a same-name shorthand in other components when renaming a prop ([4b96a78](https://github.com/vuejs/language-tools/commit/4b96a78a172bc45b67f5dbd2dfe8df6669f513b1))
- **fix:** apply a change of the Vue options in a tsconfig when TypeScript reloads the project, instead of keeping the old options until the TS server restarts ([3bd27f1](https://github.com/vuejs/language-tools/commit/3bd27f135e072bed9a25303b169d2409ff297fa8))
- **fix:** check projects that share a file with different Vue options each against its own generated code ([3bd27f1](https://github.com/vuejs/language-tools/commit/3bd27f135e072bed9a25303b169d2409ff297fa8))
- **fix:** keep generated files that a project imports in the project after "TypeScript: Reload Project", instead of failing with "No Project" ([3bd27f1](https://github.com/vuejs/language-tools/commit/3bd27f135e072bed9a25303b169d2409ff297fa8))
- **fix:** free the generated code of a project when TypeScript closes it ([3bd27f1](https://github.com/vuejs/language-tools/commit/3bd27f135e072bed9a25303b169d2409ff297fa8))

### vscode

- **feat:** the welcome page shows at once and, in Restricted Mode, asks to trust the folder instead of typing into a terminal ([d2fc4df](https://github.com/vuejs/language-tools/commit/d2fc4df9a542a8a45cd0fe9202dcaf4f6e008a95), [0d1d54c](https://github.com/vuejs/language-tools/commit/0d1d54c8ef741c07459e98799a9cc1449a8c7032))
- **fix:** find the Vue project of the welcome page without searching the workspace, which kept the CPU busy for minutes in large monorepos (#6518) ([0b72397](https://github.com/vuejs/language-tools/commit/0b7239766d19f528c8d1fe7423651c8b35244188), [ef066f5](https://github.com/vuejs/language-tools/commit/ef066f521ecec6752950251909e0cdba65b42d53))
- **fix:** ask to restart only when a setting of the server changed, not on every `vue.*` setting ([6715873](https://github.com/vuejs/language-tools/commit/671587371c7af5dd266307e4d8913866cd60fb6d))

Contributors: @johnsoncodehk, @dielenol

## 3.4.3 (2026-12-17)

### language-core

- **fix:** accept a comment after the trailing comma of `generic` (#6494) ([40e063e](https://github.com/vuejs/language-tools/commit/40e063e458b41eb363cbf039a6625b035f1e4e39))
- **fix:** keep the props of a component when `jsxSlots` has no children attribute (#6495) ([139756f](https://github.com/vuejs/language-tools/commit/139756fc611d555121aee2b7f707322f62396512))
- **fix:** treat `defineModel` `default()` methods as prop defaults (#6496) ([2cf70dd](https://github.com/vuejs/language-tools/commit/2cf70ddcf6d6983fbb040efb4923a2e56485b96a))
- **fix:** recognize CSS class names starting with a hyphen (#6497) ([bb41f02](https://github.com/vuejs/language-tools/commit/bb41f02ab972126314082a3b5f498ee872d2cea9))
- **fix:** accept a `v-bind` object with names of `dataAttributes` on an element (#6499) ([037ecbe](https://github.com/vuejs/language-tools/commit/037ecbe72bb73c39bbbd17c38cacbfb7db27b89b))
- **fix:** read the first of repeated SFC blocks and report the others (#6500) ([4a7f46d](https://github.com/vuejs/language-tools/commit/4a7f46dd5fd428c89c8e7200a8a20c34ace18467))
- **fix:** keep the return type of a generic component from becoming `any` (#6501) ([3df6775](https://github.com/vuejs/language-tools/commit/3df67752671e615b2370d21111e3e795489f7cdf))

### language-server

- **fix:** send the diagnostics of every file that opens at once, as after a restart, not only those of the last one, to editors that receive pushed diagnostics (#6505) ([52e3c37](https://github.com/vuejs/language-tools/commit/52e3c37637068caa0c8a87c3de975973a4ba85b8))

### tsc

- **fix:** free the memory of each project once `vue-tsc -b` no longer needs it, instead of keeping every project until the build ends (#6504, #6505) ([a640041](https://github.com/vuejs/language-tools/commit/a640041722e9ea3dff9f2817353d20ee59a1af6e))
- **fix:** apply a change of the Vue options in a tsconfig to the next rebuild of `vue-tsc --watch` (#6505) ([52e3c37](https://github.com/vuejs/language-tools/commit/52e3c37637068caa0c8a87c3de975973a4ba85b8))

### vscode

- **fix:** escape workspace text and restrict links on the welcome page (#6502) ([ea5a6a0](https://github.com/vuejs/language-tools/commit/ea5a6a027d660a2dfb4463d3f4cfec95b8a36b97))

Contributors: @johnsoncodehk, @dielenol, @EdAncerys, @elevatebart

## 3.4.2 (2026-12-16)

### component-meta

- **feat:** return the JSDoc tags of the component as `tags` (#6480) ([d56419c](https://github.com/vuejs/language-tools/commit/d56419c59eddddf23728aa972f71fb3cb641ee89))
- **fix:** read `exposed` of generic components under `strictNullChecks` (#6474) ([29079fd](https://github.com/vuejs/language-tools/commit/29079fd14125854783685f8f92e135eaad710b2e))
- **fix:** list every event of an `emits` array (#6478) ([9f5e3c3](https://github.com/vuejs/language-tools/commit/9f5e3c3cf9bb4e8d358cc66463c893c5220afde0))
- **fix:** read prop defaults written as methods (#6481) ([66b8341](https://github.com/vuejs/language-tools/commit/66b8341634eb8940d2905404ce19fae131d1d018))
- **fix:** list the methods of Options API components without `expose` in `exposed` (#6479) ([777fe0a](https://github.com/vuejs/language-tools/commit/777fe0aac72d8741f89149e1fe682f43c15bca0f))

### language-core

- **fix:** type Vapor SFCs through `defineVaporComponent` (#6465) ([5abeb0f](https://github.com/vuejs/language-tools/commit/5abeb0f0bd4ed366a9e58043b01484b312b3522d))
- **fix:** keep the slot checks of a Vapor SFC whose slots do not return a block (#6466) ([86508c9](https://github.com/vuejs/language-tools/commit/86508c90c5ea470c66e24f2aeae85bb7a2f8d4f3))
- **fix:** declare `__vapor` on the type of a generic Vapor SFC (#6467) ([cb6b0f3](https://github.com/vuejs/language-tools/commit/cb6b0f3c4492198627dfc34f9d9af66d2370de32))
- **fix:** don't match a void element's attributes as its end tag (#6472) ([87aeb95](https://github.com/vuejs/language-tools/commit/87aeb954a8a520c40973550bf7e772c1456660dc))
- **fix:** read template and SFC facts from the parse result (#6475) ([1141a08](https://github.com/vuejs/language-tools/commit/1141a08e018752934b402fa999b047aa35a9dd7d))
- **fix:** type the arguments of custom directives in Vapor SFCs as getters (#6477) ([5d974d9](https://github.com/vuejs/language-tools/commit/5d974d9318c15c9ef7656da59e094489bebea5e7))
- **fix:** report missing update listeners of `v-model` with `strictVModel` (#6484) ([ba28e66](https://github.com/vuejs/language-tools/commit/ba28e662a70adb01062451d75c4abc9521e27ce3))
- **fix:** ignore CSS imports inside comments, and read style comments as the style language does (#6487) ([750f365](https://github.com/vuejs/language-tools/commit/750f3653514a871678853d7ae28a97511a3bd721))
- **fix:** report syntax errors of the `generic` attribute (#6492) ([0d5ea71](https://github.com/vuejs/language-tools/commit/0d5ea71e49be532e84c10408a3cbc16687d82760))

### language-server

- **feat:** add the `vue.server.excludeStyleLanguages` setting, which leaves style languages to another server (#6463, #6468) ([17bda01](https://github.com/vuejs/language-tools/commit/17bda0194e9b24edbd0aa253483be5c82bce689d))

### vscode

- **feat:** add the `vue.syntaxHighlightingOnly` setting (#6482) ([300f798](https://github.com/vuejs/language-tools/commit/300f7986aadd638a26eb6d055542324974aadcfe))
- **fix:** highlight a quote inside an attribute name as part of the name ([f01ca3d](https://github.com/vuejs/language-tools/commit/f01ca3d5dad2e0fa69a0179f0d55774fcb7cc4ac))

Contributors: @johnsoncodehk, @niksy, @ofri-peretz, @ValentinYoushkevich, @distantnative, @SHANNWD, @cexbrayat, @EdAncerys

## 3.4.1 (2026-12-07)

### language-core

- **fix:** keep `defineProps` and `defineSlots` names in scope for CSS `v-bind` (#6450) ([b3f5097](https://github.com/vuejs/language-tools/commit/b3f50973724501f1e5dc66d6fe32be24719589f9))
- **fix:** accept the props of any member in `<component :is>` (#6452) ([1f66a06](https://github.com/vuejs/language-tools/commit/1f66a063c14c48c8b10e6800ebd795cc12d12caa))
- **fix:** report a failed codegen as an error of the file (#6457) ([e9fcf0d](https://github.com/vuejs/language-tools/commit/e9fcf0d73392b0d3248a7d41428581174be4b3f6))

### tsc

- **fix:** no `Debug Failure. False expression` when emitting declaration maps for some components (#6454) ([377cc80](https://github.com/vuejs/language-tools/commit/377cc801362849d5296322ff30c95186c2359ced))

### vscode

- **feat:** sponsor bubbles on the welcome page come out of the button's outline ([4809dbb](https://github.com/vuejs/language-tools/commit/4809dbbf439dcf181e0bdfc72ad5985a625c92a9))
- **fix:** honor the unified `js/ts.format.*` settings when formatting Vue script blocks (#6205) ([12ee8b3](https://github.com/vuejs/language-tools/commit/12ee8b34819e8ed6dc6e88b34e5ee265b2367233))
- **fix:** let the welcome page's bubbles go only while the page is drawn ([edc539a](https://github.com/vuejs/language-tools/commit/edc539a48073428c1a8897761f33d5670b615d3b))
- **fix:** release every sponsor bubble equally often on the welcome page ([f62d1db](https://github.com/vuejs/language-tools/commit/f62d1db2e1b6e280bdaad755ff3654ec40bc0ffa))

Contributors: @johnsoncodehk, @lazerg, @ondrhn, @NamesMT

## 3.4.0 (2026-12-05)

### language-core

- **feat:** add vModelPropName, deprecate experimentalModelPropName (#6440) ([9f588bf](https://github.com/vuejs/language-tools/commit/9f588bf6fa8852a829050b9e639802dadc079b7d))
- **fix:** separate script block content without trailing newline (#6346) ([d845257](https://github.com/vuejs/language-tools/commit/d8452570531e327bff68b529732c41dce1e39120))
- **fix:** type valueless directive binding value as undefined (#6335) ([6cd63e3](https://github.com/vuejs/language-tools/commit/6cd63e3c47575c4963fb3eaa8f0f2869d96284c6))
- **fix:** resolve camelCase listeners of hyphenated emits (#6344) ([ee962ef](https://github.com/vuejs/language-tools/commit/ee962ef5ea6c6c90fcb624979b3e3ba06090bfa7))
- **fix:** strip the slot parameter wrapper when its tail is split (#6329) ([31e5f34](https://github.com/vuejs/language-tools/commit/31e5f342f9b505056e807b97c478c366df9d2eee))
- **fix:** emit the inference-only props copy as written (#6371) ([b77bba3](https://github.com/vuejs/language-tools/commit/b77bba35e9fa78b4bdab6baf8588a4e4c9469ce7))
- **fix:** type narrowed template bindings by declaration, not by assertion (#6396) ([16cc6fb](https://github.com/vuejs/language-tools/commit/16cc6fb2fd2ea4077aba30b671cc0ba26dea7c5e))
- **fix:** keep a JSDoc `@import` of `<script setup>` at module scope beside `<script>` (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** keep an import after a statement of `<script setup>` at module scope (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** annotate the props parameter of a defineModel default through an alias (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** include the models of a component with a runtime defineProps argument at target 3.6 (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** keep the type aliases of JS components out of their declarations (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** give the props that have defaults to the runtime props option of a component (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** read the template's bindings in v-slot parameter types (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** resolve the directives option by the keys Vue searches (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** do not report htmlAttributes on components as unknown props (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** link the listeners of a declared event prop to the prop (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** map no code to the tag of an element that the source does not write (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** annotate the props parameter in the copy of a defineModel default (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** link template directives to their declarations (#6400) ([93d2ea6](https://github.com/vuejs/language-tools/commit/93d2ea69e4fd9572c13cb28d2ff2cafc49253179))
- **fix:** keep the setter type of a ref that the template narrows in a union with a non-ref (#6403) ([e889b7e](https://github.com/vuejs/language-tools/commit/e889b7e4d554ae92401d40ab6e3660c2d166d874))
- **fix:** give the setup result of a generic component a type alias (#6405) ([8780186](https://github.com/vuejs/language-tools/commit/87801867ed0e95ecaf68c424831837d0bde6fab1))
- **fix:** generate a valid listener for an empty event expression (#6362) ([e80a989](https://github.com/vuejs/language-tools/commit/e80a989854961923a699827d24644df1843f4a0d))
- **fix:** keep runtime emits when combined with defineModel (#6326) ([09cb67d](https://github.com/vuejs/language-tools/commit/09cb67d5e886e0a53b3cd8c7aefee07f48ee0eef))
- **fix:** omit declared props from inherited attrs of generic components (#6376) ([db16754](https://github.com/vuejs/language-tools/commit/db167543fd0a0c3296426e048d14d15ce28abeff))
- **fix:** declare the CSS modules type outside the template function (#6340) ([83757a5](https://github.com/vuejs/language-tools/commit/83757a5e6643a8c2078686747355b58bb755184d))
- **fix:** inline element types of template refs in emitted declarations (#6351) ([302c3ef](https://github.com/vuejs/language-tools/commit/302c3ef881066f1dda38db6360afdb18977d29d6))
- **fix:** keep `defineModel` default factories valid with a model type or bare parameter (#6236) ([6a1ebbe](https://github.com/vuejs/language-tools/commit/6a1ebbe53e690f4d41ee1ddab4a50f48dc8d9e8f))
- **fix:** preserve component prop expressions during inference (#6277) ([dd13e6e](https://github.com/vuejs/language-tools/commit/dd13e6ec9ae1007fa1d5e3e9028ebe43c88b8941))
- **fix:** keep generic functions passed to props from fixing component type parameters (#6342) ([5bed9c2](https://github.com/vuejs/language-tools/commit/5bed9c250b01df732992229391062d1755fc677d))
- **fix:** generate valid JavaScript template-ref hoists (#6281) ([9c359ce](https://github.com/vuejs/language-tools/commit/9c359ce152b04aee9f42f71e4f5c033aedd7c0cb))
- **fix:** resolve generic constraints of setup bindings read in `v-bind` (#6336) ([cf1b1fa](https://github.com/vuejs/language-tools/commit/cf1b1faf2bc37b89145b2f8e6faf174a4b8660ed))
- **fix:** keep completion on template token boundaries (#6260) ([077e834](https://github.com/vuejs/language-tools/commit/077e834e1ed61029453edf33b60a1ee4e6b5b08a))
- **fix:** ignore the diagnostics of the fallthrough props copy instead of mapping them ([cf904a1](https://github.com/vuejs/language-tools/commit/cf904a1ab24e1d4a53696df15029bfd8749e3580))
- **fix:** read the props of a `defineModel` default through a function ([bf03663](https://github.com/vuejs/language-tools/commit/bf0366374c957bd3f92802414ec319b246ab50aa))
- **fix:** do not report TS4111 for slot names and tags under noPropertyAccessFromIndexSignature (#6389) ([32f2072](https://github.com/vuejs/language-tools/commit/32f20729cb4d20bf5d66a5c900154ded50bab82f))
- **fix:** type-check native .prop bindings against DOM types (#6379) ([4adac72](https://github.com/vuejs/language-tools/commit/4adac727be7a8710c918766311d1338d9928353d))
- **fix:** accept overrides of the props a fallthrough root sets, and keep a declared prop's type (#6432) ([3f22efc](https://github.com/vuejs/language-tools/commit/3f22efcaf29f801cd0ab5339be291ec93722f7d9))
- **fix:** construct only the constructable members of a component (#6372) ([f8ede47](https://github.com/vuejs/language-tools/commit/f8ede473a2038feffa620d2f88bfc2fb59264e3a))
- **fix:** drop empty SFC blocks as @vue/compiler-sfc does (#6433) ([9913cf5](https://github.com/vuejs/language-tools/commit/9913cf50cefba7aeda2bfb067d34b9c10571b90f))
- **fix:** check the template of a component with an `expose` option against its internal instance (#6434) ([250d0a2](https://github.com/vuejs/language-tools/commit/250d0a26e51882f62208267ae3ad4d7dfc065a3e))
- **fix:** let a tsconfig override the `strictTemplates` it extends (#6443) ([091dc9f](https://github.com/vuejs/language-tools/commit/091dc9f5bb504dcfbf5e09a0c0955d980af04f5c))
- **fix:** apply the `vueCompilerOptions` of an `extends` array in order (#6444) ([b1b3a4b](https://github.com/vuejs/language-tools/commit/b1b3a4b7fc1abb0abaf498c959cb78c5abf9340e))

### language-plugin-pug

- **fix:** map a class literal value to the literal (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** read attribute values from code with CRLF line ends (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** map the end of a self-closing element to the end of its pug start tag (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** type-check a mixin body where it is called (#6369) ([4011ab8](https://github.com/vuejs/language-tools/commit/4011ab8d6160616eb481149e8f40b87edfb1e6d7))

### language-service

- **feat:** choose the component hover format from the client's capabilities (#6066) ([f103b32](https://github.com/vuejs/language-tools/commit/f103b3206ca8d5e8c3dd5238f4b8bc5b57eff783))
- **feat:** redesign the component hover table (#6422) ([3cb51bf](https://github.com/vuejs/language-tools/commit/3cb51bf064c6c6637e3eababc0681d2e4fc6c740))
- **fix:** place components option edit of document drop in script block (#6290) ([d337e2d](https://github.com/vuejs/language-tools/commit/d337e2d6a26fb89dacd8a598fac3d0850ee26619))
- **fix:** skip document drop into an SFC without script (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** suggest define assignments only in script setup (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** insert a dropped or extracted component into the Options API components without reprinting them (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** escape types, defaults and names in the component hover table (#6421) ([4466271](https://github.com/vuejs/language-tools/commit/4466271540d4a78af26167cb2412bd184ec6bb5b))
- **fix:** resolve template auto-import items against their own document (#6268) ([970f69e](https://github.com/vuejs/language-tools/commit/970f69e193fc49cdc3521162de9f1d6a7665162e))

### component-meta

- **fix:** give the returned expression of a single-return block default (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))
- **fix:** find the defaults of quoted prop names (#6397) ([85bc68f](https://github.com/vuejs/language-tools/commit/85bc68f70569b943be6cd573b1378bfdd36feb02))

### tsc

- **fix:** discard incremental build info after a vue-tsc upgrade or vueCompilerOptions change (#6431) ([ea60968](https://github.com/vuejs/language-tools/commit/ea609688a13d728aca2762457eebb97bafee1965))

### typescript-plugin

- **fix:** capitalize component name in import completions (#6284) ([ff898ef](https://github.com/vuejs/language-tools/commit/ff898efdc69f9477018221582fd7e2ed6bfd71d6))
- **fix:** do not insert `.value` after a ref that the template reads unwrapped (#6402) ([d736046](https://github.com/vuejs/language-tools/commit/d7360461b97b0e1a4e42de7b37d1065d44cb9f81))

### vscode

- **feat:** derive the Vue TextMate grammars with Monogram (#6085) ([537381d](https://github.com/vuejs/language-tools/commit/537381dbb704061de828e2f824974c36a9b14c08))
- **feat:** support syntax highlighting in Restricted Mode (#6347) ([1b6088c](https://github.com/vuejs/language-tools/commit/1b6088cec345fe703933798f9c5ae9579c426370))
- **feat:** redesign the welcome page (#6445) ([5a963c9](https://github.com/vuejs/language-tools/commit/5a963c9ba6b363fac6d706bbe9635dd4add789ff))
- **fix:** keep Vue directives out of script and style blocks in pug (#6418) ([edbec72](https://github.com/vuejs/language-tools/commit/edbec721958300568263b87f8a19def21937c4e9))
- **fix:** cache the reactivity analysis language service per project (#6327) ([ca36a14](https://github.com/vuejs/language-tools/commit/ca36a14e5feab46ef734b2e1d36ea90e83811fa9))
- **fix:** skip hot-swap when TypeScript exports are getter-only (#6374) ([a77b650](https://github.com/vuejs/language-tools/commit/a77b650b186a907f2f530fb70c8ebbc1f1ed4d6f))
- **fix:** highlight directive modifiers and slot names as Vue reads them ([805cf0d](https://github.com/vuejs/language-tools/commit/805cf0de4cc1033147db19df0d09b106e059a472))

Contributors: @johnsoncodehk, @lazerg, @serkodev, @ondrhn, @ValentinYoushkevich, @darkbasic, @zcf0508, @thelastbackspace, @og-orca, @officialasishkumar, @mkantautas, @jak-ch-ll, @jack-worman, @fazulk, @danielroe, @alecgibson, @akzarma, @Skandesh, @MFA-G, @EnesKartal, @CEXpp

## 3.3.14 (2026-10-30)

### language-core

- **fix:** isolate template virtual code from setup control flow ([d31557b](https://github.com/vuejs/language-tools/commit/d31557b1fc551d4fe4c765ec69de63bfa68499a3))
- **fix:** re-assert dot-value bindings in template closures ([4524874](https://github.com/vuejs/language-tools/commit/4524874cd4f4d320abd96f5661d12d7ab05b01d9)) ([f9c908f](https://github.com/vuejs/language-tools/commit/f9c908fbe7996db6150edfcbdace98b476a4ab04)) ([b65e458](https://github.com/vuejs/language-tools/commit/b65e458d1425d03f42e715ee844181de02788f18))
- **fix:** avoid TS2454 from the withDotValue assertion ([c774144](https://github.com/vuejs/language-tools/commit/c774144d3ff0eb6ddc8a70b44de1b0bf7d8f760b))
- **fix:** use a const type parameter in `__VLS_unwrap` to keep literal bindings on TS 7.1 ([ce6c1de](https://github.com/vuejs/language-tools/commit/ce6c1de8a1ea0b8ef5ded8c1015a864a36ae465e))
- **fix:** avoid `never` slot props for dynamic slot names in generic components ([7957e7f](https://github.com/vuejs/language-tools/commit/7957e7f611b3ca9c1646720637b32686ec77d83b))
- **fix:** omit emitted events from inherited attrs of generic components ([2d94d89](https://github.com/vuejs/language-tools/commit/2d94d89a08248f4c0162e608d9714e8d7a793ffc))
- **fix:** check bindings of generic directive hooks ([0cb7d92](https://github.com/vuejs/language-tools/commit/0cb7d92451789643c7429cc7e84ca4dcf7925617))
- **fix:** wrap the v-model assignment target in parentheses ([9bb1dc9](https://github.com/vuejs/language-tools/commit/9bb1dc965b41d577447ec2ba2363424eb3f02b5b))
- **fix:** type the `$event` parameter of inline handlers explicitly ([d3b42a1](https://github.com/vuejs/language-tools/commit/d3b42a1597e33e64101c5274b48ab9752b3feb8c))
- **fix:** type unknown components without diagnostic filters ([b3909a3](https://github.com/vuejs/language-tools/commit/b3909a3eaca6cccd1ac632eb3976293da20a118c))
- **fix:** keep leading `@ts-nocheck` and `/// <reference>` effective in script setup ([c2e2e6f](https://github.com/vuejs/language-tools/commit/c2e2e6fdaba645484410da50e6df41456b4e157e))
- **fix:** declare component context vars before slot code ([b7c773d](https://github.com/vuejs/language-tools/commit/b7c773dd78a6774e7f9d1aa81f0094c8219a82ae))
- **fix:** avoid non-null assertion in JS slot codegen ([5633525](https://github.com/vuejs/language-tools/commit/563352582469699e7696d402d41ae92b832342ae))
- **fix:** restore tag navigation for barrel imports ([6358d15](https://github.com/vuejs/language-tools/commit/6358d15bbeefdbb03928a2c46d6f7c5b816d6e1f))
- **fix:** map the whole hyphenated directive name in the auto-import access ([beb0151](https://github.com/vuejs/language-tools/commit/beb01511f07e51b9bd1cd0cd8e789855599fa03b))

### language-service

- **fix:** prevent crash on malformed `html.customData` configuration ([3961653](https://github.com/vuejs/language-tools/commit/396165305d074c6562ce971c057b8de9d698e695))

### typescript-plugin

- **fix:** show unwrapped type when hovering setup refs in template ([c742c14](https://github.com/vuejs/language-tools/commit/c742c14bc839703aa3448bdf05dc359ad825d74e))

Contributors: @johnsoncodehk, @lazerg, @ValentinYoushkevich, @so1ve, @WangKepeople

## 3.3.13 (2026-10-10)

### language-core

- **fix:** generate setup macros without static imports ([85f665e](https://github.com/vuejs/language-tools/commit/85f665e9397b028c48d3ddd6ecd9a46e3fadeb94))

### vscode

- **fix:** avoid `registerHooks` on buggy Node versions ([7e0d6c4](https://github.com/vuejs/language-tools/commit/7e0d6c4c62d3e0a356968593c34e4aae8e9b9cd5))

Contributors: @KazariEX, @serkodev

## 3.3.12 (2026-10-02)

### language-core

- **security:** improved handling of untrusted Vue files ([cea0698](https://github.com/vuejs/language-tools/commit/cea069882606d62b31199a75a3013b99d3db7144))
- **feat:** infer first parameter type of default factory for `defineModel` ([1be73b8](https://github.com/vuejs/language-tools/commit/1be73b8f944fc4b571e2122255403f1f9b8fdad2))
- **feat:** report duplicate CSS module names, including non-identifier names ([d41d919](https://github.com/vuejs/language-tools/commit/d41d919b003c541a3af26982d9509162d01b0997)) ([ffb85e5](https://github.com/vuejs/language-tools/commit/ffb85e57723d4a1a5107d43c0a09408814c4608a))
- **fix:** keep union props when using withDefaults ([084f30f](https://github.com/vuejs/language-tools/commit/084f30f6b764d4da97d4bc3be9ff3020d74e42d5))
- **fix:** keep inference-only props string single-line with block comments ([55ca36f](https://github.com/vuejs/language-tools/commit/55ca36fa864f60a6bf0d1113e1070a5469956014))
- **fix:** support calling template bindings without `.value` ([7ad4a94](https://github.com/vuejs/language-tools/commit/7ad4a94196d856d105f57ba91683c3c54a3dbe9c))
- **fix:** avoid type guards missing from the tsc bundle in template binding analysis ([e743e80](https://github.com/vuejs/language-tools/commit/e743e80e127400bbf57f829f880bd433756e4882))
- **fix:** pad directive hook signatures to check short-arity directive bindings ([94052b8](https://github.com/vuejs/language-tools/commit/94052b85199f8d1ea5458c02ce70c3ce99a871ee))
- **fix:** `vueCompilerOptions.plugins` now overrides the inherited list instead of being deduplicated on resolve ([4fa9e97](https://github.com/vuejs/language-tools/commit/4fa9e9784e4b5028c23b180839c2302d15e8a4a7)) ([c0e5d2e](https://github.com/vuejs/language-tools/commit/c0e5d2ed78a01e83af648c655381b12b405860dd))
- **fix:** eliminate synthesized ignore comments across codegen, scoped class aliases and compound event handlers ([dbcb7de](https://github.com/vuejs/language-tools/commit/dbcb7de7ad569057fe77d49f1d1b3ac8b4ec53d4)) ([eccb74a](https://github.com/vuejs/language-tools/commit/eccb74a5d9af138dd585f678456fb0590052e5f3)) ([612ae32](https://github.com/vuejs/language-tools/commit/612ae323e3cd835d32dbcfadb720e8349d073361))
- **fix:** correct template mapping boundaries and eliminate unmapped diagnostics ([04954dd](https://github.com/vuejs/language-tools/commit/04954ddb380b459be3d3cd593b092511bb6531af)) ([8c85e38](https://github.com/vuejs/language-tools/commit/8c85e38870010ee69246ff9f88e38d9973aadd15)) ([af7a194](https://github.com/vuejs/language-tools/commit/af7a1944462e5dbfce254f0102a0ee281291452c)) ([90f8207](https://github.com/vuejs/language-tools/commit/90f82073b666cce5c7480689eecb398979b973aa))
- **fix:** stop typedef JSDoc from leaking into emitted dts ([d4d4139](https://github.com/vuejs/language-tools/commit/d4d41393fa9a5e626b65633518bb5fa5647b7224))
- **perf:** precompile attribute glob matchers ([7d2e603](https://github.com/vuejs/language-tools/commit/7d2e6030c61180096ad1b8f49923fdf77d740abf))

### component-meta

- **fix:** stop checking JS Vue files as TS ([045a6a7](https://github.com/vuejs/language-tools/commit/045a6a7eb5afa987b09a85a483eef118cbdcaaf3))

### typescript-plugin

- **fix:** don't abort reference span fix-up at style-less files ([e46126c](https://github.com/vuejs/language-tools/commit/e46126c95682751ed2702355794563550a270edf))

### tsc

- **fix:** prevent watch mode crash on incremental build ([a59da36](https://github.com/vuejs/language-tools/commit/a59da367002ffeb530edd8371493539d5387ea33))

### vscode

- **perf:** reduce focus mode overhead ([b0936d1](https://github.com/vuejs/language-tools/commit/b0936d1c77b68dcc5d888dfd670fe527c5c8ce0d))

Contributors: @johnsoncodehk, @serkodev, @KazariEX, @00200200, @camonunez, @Cherry, @hungateJoseph, @uturnr, @ValentinYoushkevich, @xia-chao

## 3.3.11 (2026-08-21)

### language-core

- **fix:** generate full fragment props for type checking ([fd6dada](https://github.com/vuejs/language-tools/commit/fd6dadab91832f60ade8020de6c6947a1115a55f))

### language-service

- **fix:** invalidate tag and prop casing detection after template changes ([879ee9a](https://github.com/vuejs/language-tools/commit/879ee9a4dd38168224a81fe688056c692b608bb6))

### component-meta

- **fix:** invalidate module resolution caches when deleting files ([8359c44](https://github.com/vuejs/language-tools/commit/8359c447a04091b07c6845b768defc4a5c637b24))

### tsc

- **fix:** make extension retry errors serializable across IPC ([05ab009](https://github.com/vuejs/language-tools/commit/05ab00944825815fb5dc5e70a468893a1476fde9))

### vscode

- **feat:** make the welcome page configurable ([3134351](https://github.com/vuejs/language-tools/commit/3134351eadbeedc28c8a05a80f343e3cf1d63048)) ([317ab6a](https://github.com/vuejs/language-tools/commit/317ab6a4056a7cc7ee5b81db27f35278bb7afd23))

Contributors: @serkodev, @pierreedbrg

## 3.3.10 (2026-08-15)

### language-core

- **fix:** ignore trailing whitespace after generic parameter commas ([6e3aea9](https://github.com/vuejs/language-tools/commit/6e3aea91617459a43849b146b85c15f5b8663a6d))
- **fix:** resolve `v-for` item type over generic sources ([8e78c5d](https://github.com/vuejs/language-tools/commit/8e78c5dc3017a9bae511123d49ec92d5719668f5))
- **fix:** do not extract SFC blocks across inline Markdown code ([055b9c7](https://github.com/vuejs/language-tools/commit/055b9c7530428a15f304c9c784dc113483faaf06))

### language-service

- **fix:** serialize template data provider access across concurrent requests ([2808dbe](https://github.com/vuejs/language-tools/commit/2808dbebe28d8b2d09723088c00f76bdb866dde4))

### typescript-plugin

- **fix:** resolve requests against the owning project ([10c9168](https://github.com/vuejs/language-tools/commit/10c9168199db6e51c7d321492d2bdcd17c0c9fc9))

### tsc

- **fix:** support different extension sets across project references ([cb65247](https://github.com/vuejs/language-tools/commit/cb65247aa3c8ad2e858d13c7d60d2c0de76e3777))

### vscode

- **feat:** patch `typescript.js` via `--require` to support read-only file systems ([0c47258](https://github.com/vuejs/language-tools/commit/0c4725821bf5f09f288cc46e67a488d2292eb77b))
- **fix:** isolate custom TypeScript plugin paths between profiles ([47216a9](https://github.com/vuejs/language-tools/commit/47216a9dedfffac526d417f4fc1b1518200671e1))
- **fix:** update output file name for production ([5616255](https://github.com/vuejs/language-tools/commit/5616255c475158e0b50d7b4c8828761a2d301bf3))

Contributors: @serkodev, @KazariEX, @lazerg

## 3.3.9 (2026-07-31)

### language-core

- **feat:** check unused generic type parameters ([9d08c43](https://github.com/vuejs/language-tools/commit/9d08c434df99a97083a1f08c149bb55621a57a31))

### language-service

- **fix:** preserve trailing and current directive modifiers when completing inside a directive, and when filtering duplicates ([3e362fb](https://github.com/vuejs/language-tools/commit/3e362fbd134e30b06c1cd963f84be7c1cc28f222)) ([d8afe9e](https://github.com/vuejs/language-tools/commit/d8afe9e39d43061fb2c4b6b85a484d13ac66aa47)) ([f4e584b](https://github.com/vuejs/language-tools/commit/f4e584beedad23cc1d1bdb4ce8956455efd616f3))

### component-meta

- **feat:** expose runtime values of enum members in schema ([00ce7ec](https://github.com/vuejs/language-tools/commit/00ce7ec19bd62c6ed9d8e0a3c4951d4ac23e8540))
- **fix:** keep `getProgramAndFile` free of side effects ([c99eb00](https://github.com/vuejs/language-tools/commit/c99eb007cc14538bc400379539c43d31ec3caced))

### workspace

- **feat:** migrate build and tests to `typescript-native-bridge` ([c4e58ea](https://github.com/vuejs/language-tools/commit/c4e58eaaa3c8eec542f161e0a3980bd9396e1c08))

Contributors: @KazariEX, @johnsoncodehk, @lazerg, @seanogdev, @valentinpalkovic

## 3.3.8 (2026-07-22)

### language-core

- **feat:** support vapor directives ([6a5334c](https://github.com/vuejs/language-tools/commit/6a5334ce63163009bbaede9fe8ddac627041da89))
- **refactor:** pass end offsets to `Boundary.start` and drop the unmapped string literal key generation branch ([894a2aa](https://github.com/vuejs/language-tools/commit/894a2aa9b9e52b8cfb387da8dbbb0333045817b8)) ([4e343d4](https://github.com/vuejs/language-tools/commit/4e343d44a5c10245365219736d55993994d9c8ce))

### workspace

- **chore:** upgrade to TypeScript 7 and support `@typescript/typescript6` ([1ef7ecb](https://github.com/vuejs/language-tools/commit/1ef7ecbd0ab9b475e8e3aed791a1606be8bfa8d1))

Contributors: @KazariEX, @liangmiQwQ, @WaldemarEnns

## 3.3.7 (2026-07-08)

### language-core

- **fix:** wrap single expression event handlers to avoid ASI after `return` ([b1a8452](https://github.com/vuejs/language-tools/commit/b1a845257e474f1199eb6372a7189b2b9766d9cf))
- **refactor:** add `__VLS_StyleScopedClasses` to generated types ([8023ac4](https://github.com/vuejs/language-tools/commit/8023ac462f51e3b213e119439fe713ecc7af5e51))

### typescript-plugin

- **fix:** filter const globals from template completions ([a618ad5](https://github.com/vuejs/language-tools/commit/a618ad524f5c8c50f81be2482e10f0ca248b54ef))

Contributors: @KazariEX, @johnsoncodehk

## 3.3.6 (2026-06-30)

### language-core

- **fix:** treat event handler expressions as compound more accurately, preserving return types ([1fdd511](https://github.com/vuejs/language-tools/commit/1fdd51124720bac42fb90a1b1cbe2cf099c077cf)) ([8440da6](https://github.com/vuejs/language-tools/commit/8440da62e14814dd5e610add5a038ef35b4cec47)) ([9b6fb7f](https://github.com/vuejs/language-tools/commit/9b6fb7fc787f8c5fafa7a315e79431eb8d466a45))
- **fix:** make generic component internal context inference type-safe across the `.d.ts` boundary ([bff182a](https://github.com/vuejs/language-tools/commit/bff182a752f5c79fbd475513ad584cfe7ea9d423))
- **fix:** match upstream CSS `v-bind` parsing behavior ([5b450ce](https://github.com/vuejs/language-tools/commit/5b450ceb39d3e4c3af532ce84d8735317982c705))
- **fix:** include setup bindings as potential component names ([c0e42fd](https://github.com/vuejs/language-tools/commit/c0e42fdc5529d6dcbe972de6a7a5e4d2b293a79f))
- **perf:** reduce boundary code feature allocations and cache inline TS ASTs in a `WeakMap` ([f69712f](https://github.com/vuejs/language-tools/commit/f69712f8d1f7e705d3ae8a2ee4ef7e91eea9eb62)) ([c82592d](https://github.com/vuejs/language-tools/commit/c82592d40969484cc25f4ad90144d37662821c15))
- **refactor:** centralize code features and deprecate `allCodeFeatures` ([5cdf4da](https://github.com/vuejs/language-tools/commit/5cdf4dae33f7503a7f934dc73fd61278bcc4506d))

Contributors: @KazariEX, @Holiden

## 3.3.5 (2026-06-13)

### language-core

- **fix:** include event modifiers and raw event parts in duplicate listener checks ([13b9eae](https://github.com/vuejs/language-tools/commit/13b9eae1ad4dc0cd5b638e5cd95f1a3717e55acb)) ([59ebc40](https://github.com/vuejs/language-tools/commit/59ebc402c208426a96e599d98a1bbd6a385fb292))

Contributors: @KazariEX

## 3.3.4 (2026-06-08)

### language-core

- **fix:** detect duplicate event listeners across name formats ([e70cb29](https://github.com/vuejs/language-tools/commit/e70cb29379a93591d63a4e3d6c5c630d483c6d81))
- **fix:** camelize slot props regardless of the `htmlAttributes` option ([3adbe2c](https://github.com/vuejs/language-tools/commit/3adbe2cc5e65397edc55d103ba430a00b5941c93))
- **fix:** only exclude already-set props from inherited attrs when `checkRequiredFallthroughAttributes` is enabled ([9bc36fc](https://github.com/vuejs/language-tools/commit/9bc36fc6a34622d672a02423f2b847d6bbe0932d))

### language-service

- **fix:** respect var hoisting for destructured props hints ([cbd4ea0](https://github.com/vuejs/language-tools/commit/cbd4ea00db12ab6b6800987e9d22f54639aff38b))

### typescript-plugin

- **fix:** do not treat `class` and `style` as a boolean property ([f80e063](https://github.com/vuejs/language-tools/commit/f80e0633db7fbab3c584cb65d0cd8c2f8632f8a6))

Contributors: @KazariEX, @whysopaul

## 3.3.3 (2026-05-30)

### vscode

- **fix:** preserve TS auto imports behavior in Vue files ([1d672b6](https://github.com/vuejs/language-tools/commit/1d672b6df8863fb45810e5480ec8ad6665b2e5da))
- **fix:** prevent grammar scopes leakage in capitalized tags ([cd7a6e5](https://github.com/vuejs/language-tools/commit/cd7a6e53d58111640f116d1e19f1c1cf06c7157d))

### workspace

- **fix:** read PR title from env in the `auto-version` workflow to prevent injection ([b51c92d](https://github.com/vuejs/language-tools/commit/b51c92dcfbf9e015531d1fbf3a6ca3c45760fb20))

Contributors: @KazariEX, @arpitjain099

## 3.3.2 (2026-05-25)

### language-core

- **feat:** preserve literal types for inline `v-for` sources ([11b390c](https://github.com/vuejs/language-tools/commit/11b390ce4e7ddf6ce3d5d01c8985280e5a57d753))
- **fix:** align `v-bind` shorthand identifier skipping with interpolation ([4f50ebe](https://github.com/vuejs/language-tools/commit/4f50ebe3de53bf3c1cc2fae0475dfdd3655ca913))

### vscode

- **feat:** transform tsserver content ([168c7fa](https://github.com/vuejs/language-tools/commit/168c7fa952d6e3d229ba076dcc097c4cf16cd109))
- **fix:** do not mark the trailing slash in capitalized self-closing tags as invalid ([6f49ca0](https://github.com/vuejs/language-tools/commit/6f49ca02d41efa3b7b27918e204bc4c671a6be1a))
- **fix:** fall back to the original tsserver path when the proxy write fails ([7aeb5f3](https://github.com/vuejs/language-tools/commit/7aeb5f3af0ed7144d14d2ed7c53a2c7e450a356b))

Contributors: @KazariEX, @kkesidis, @suisanka

## 3.3.1 (2026-05-19)

### language-core

- **fix:** avoid extraneous children error for conditional slots ([846157a](https://github.com/vuejs/language-tools/commit/846157a4965e7e4f314fa3f3ae0cc21283b5bc60))

### language-service

- **refactor:** replace scanner-based missing props hints detection with AST traversal ([ded171f](https://github.com/vuejs/language-tools/commit/ded171f37631f25bb790747eab30422e3cb44ba8))

### typescript-plugin

- **fix:** get component prop details from symbols and skip unchecked JS identifiers ([a6476f2](https://github.com/vuejs/language-tools/commit/a6476f24caba810c5f2789194d05638721b3c640)) ([77f1849](https://github.com/vuejs/language-tools/commit/77f184943a9e1529c2ba01f94eeb30275da54104))

### vscode

- **fix:** resolve the typescript plugin path from the resolved server path ([1e25954](https://github.com/vuejs/language-tools/commit/1e25954bec92d5952666003803d7eb99093054d4))

Contributors: @KazariEX

## 3.3.0 (2026-05-18)

### language-core

- **feat:** check required fallthrough attributes ([ee5e76a](https://github.com/vuejs/language-tools/commit/ee5e76a2098a21b9c2a5b706402780e6023a00e5))
- **fix:** penetrate `v-if` branch fragments when collecting single root nodes ([6c13831](https://github.com/vuejs/language-tools/commit/6c138315dd686f39b05aeca6fd575b9954b76c37))
- **refactor:** rename the `Sfc` APIs to `IR` ([dc941c7](https://github.com/vuejs/language-tools/commit/dc941c72d2fa64ebbaa300431d475253c80a1884))

### language-service

- **feat:** re-support `html.customData` ([94da05a](https://github.com/vuejs/language-tools/commit/94da05ae135ace74ea76999cac48e0e667991cd5))
- **fix:** strip `=""` only for plain boolean props completion edits, and reset to the default data provider after running with the Vue data provider ([c224e6a](https://github.com/vuejs/language-tools/commit/c224e6ac567877c3f35d9ce8d3031177f9155d40)) ([55af099](https://github.com/vuejs/language-tools/commit/55af099dfc40fd42e23915a8568ba95c1df674f0))
- **fix:** reuse ASTs for define assignment suggestions and avoid duplicate attrs and props requests ([34beaf3](https://github.com/vuejs/language-tools/commit/34beaf3000d2f2c582d64e08826d1d541fdd2451)) ([c8e435d](https://github.com/vuejs/language-tools/commit/c8e435dc0219d1d2a4be19f9a85b44801ef5f239))

### typescript-plugin

- **feat:** refine props completion to follow TS behavior, filtering fallback global completions and only returning props for component nodes ([cc9585a](https://github.com/vuejs/language-tools/commit/cc9585aba180a3905082648c6c7bdff49a7445b6)) ([154d94d](https://github.com/vuejs/language-tools/commit/154d94daa3de6892d5e3bf2f22afc873103d0274)) ([fd53569](https://github.com/vuejs/language-tools/commit/fd53569a9558ae8ac6098b2b89da68650364a521)) ([e2181c5](https://github.com/vuejs/language-tools/commit/e2181c58e794601c3f5ce93d8c2fb0081a9a7232))

### vscode

- **fix:** write typescript plugins at build time ([cabd9c6](https://github.com/vuejs/language-tools/commit/cabd9c69ea13cee8bef6079a0f489b3f8f14fa67))
- **fix:** avoid infinite diagnostics on Vue files when project diagnostics is enabled ([0614a53](https://github.com/vuejs/language-tools/commit/0614a53c1a0253186c5f7ec4abee6d3ca6b8d3b5))
- **fix:** include `extraFileExtensions` in the tsserver `configure` request payload ([818226a](https://github.com/vuejs/language-tools/commit/818226af9c5c81612a389ac544a158b7ef1e092f))

Contributors: @KazariEX, @Bomberus

## 3.2.9 (2026-05-14)

### language-core

- **perf:** rewrite a subset of template node transforms ([680aae5](https://github.com/vuejs/language-tools/commit/680aae5dee1e533e03151ef70a77319ec5aeb566))
- **fix:** do not process inline markdown syntax in semantic-aware segments ([e857bfa](https://github.com/vuejs/language-tools/commit/e857bfaaa07991ddf5f09a251ec4279e13b3a6d9))

### vscode

- **fix:** trigger file rename edits when moving folders with Vue files ([3fb3329](https://github.com/vuejs/language-tools/commit/3fb3329dfb959ad84fb3a692acbcf0a6684fa410))

### workspace

- **chore:** bump volar services to 0.0.71 ([58ee658](https://github.com/vuejs/language-tools/commit/58ee6583213394a47361c3922423157c2791288f))

Contributors: @KazariEX, @TRIS-H

## 3.2.8 (2026-05-04)

### language-core

- **fix:** replace inline code blocks after SFC block processing ([de8c2af](https://github.com/vuejs/language-tools/commit/de8c2af04c3b413de7754fb29599fca3e58aebb2))
- **fix:** support navigation for kebab-case declarations in `GlobalComponents` ([e3298b6](https://github.com/vuejs/language-tools/commit/e3298b6de90c616776660112bbc6c2d063e51e2f))
- **refactor:** generate template helper names ([5a8cfa9](https://github.com/vuejs/language-tools/commit/5a8cfa9021d7b39e791bafabec3fdf3a6515972e))

### language-service

- **feat:** support TS module resolution for SCSS `@import` navigation ([d1b01ec](https://github.com/vuejs/language-tools/commit/d1b01ecd11d73d690ee95924f5d4bf5f5703bc1a))
- **refactor:** get void elements from the default html provider ([dc7fc80](https://github.com/vuejs/language-tools/commit/dc7fc8087e52e0cd310eb6af9989be208b9ac36c))

### typescript-plugin

- **fix:** replace language service per-method overrides with a proxy ([d03866c](https://github.com/vuejs/language-tools/commit/d03866c3b7cb0e073b60d28c7be45af29f23d87e))

Contributors: @KazariEX, @Gehbt

## 3.2.7 (2026-04-19)

### component-meta

- **fix:** preserve non-ASCII characters in prop default values ([a954b9c](https://github.com/vuejs/language-tools/commit/a954b9c563ebcff9233ddf63a05e5de4485f3a8c))

### workspace

- **chore:** bump typescript to 6.0.3 ([1e54c84](https://github.com/vuejs/language-tools/commit/1e54c84b33f7733feb54e7667ca161da6c548b85))

Contributors: @ef81sp, @KazariEX

## 3.2.6 (2026-03-17)

### language-core

- **fix:** generate `$slots` type in template correctly with `defineSlots` ([b04ff1a](https://github.com/vuejs/language-tools/commit/b04ff1a7e5ef2d51e6fbe2996cc5cfeeafaceb74))
- **fix:** infer only the readonly component of arrays in `v-for` ([ada2857](https://github.com/vuejs/language-tools/commit/ada28571aa6a0dad141c0d4e7b0ba1d595cce7d2))

### language-service

- **fix:** avoid false positives for destructured props detection on binding property names ([c8dc720](https://github.com/vuejs/language-tools/commit/c8dc720b38ddec16e87d0ac58522c1ad49134f57))

### vscode

- **fix:** use regex for TS extension patching to support VS Code 1.110+ ([9991d43](https://github.com/vuejs/language-tools/commit/9991d432b2fb25ee4078df5a82bb3154b37fdfd8))

Contributors: @KazariEX, @ascott18, @ebiryu

## 3.2.5 (2026-02-21)

### language-core

- **fix:** re-parse the template when interpolation syntax breaks ([83ddb4b](https://github.com/vuejs/language-tools/commit/83ddb4babb0a0f3f9bcad9e7cdd040a99cb119be))

### language-service

- **fix:** use the default html data provider for document symbols ([1932c1c](https://github.com/vuejs/language-tools/commit/1932c1c4968b2dae6d6a9eace9e53a8a68fe40dd))

### language-plugin-pug

- **fix:** handle backtick attributes containing both quote types ([dbaa710](https://github.com/vuejs/language-tools/commit/dbaa710eaa7330abdaf432101e5b52bfdcacda22))

### workspace

- **docs:** document all packages with a consistent README structure, and update the tsconfig schema of the `plugins` option ([0c4c509](https://github.com/vuejs/language-tools/commit/0c4c50993563cbbea3f98bc3338cdfb5f86566a7)) ([3ffeab3](https://github.com/vuejs/language-tools/commit/3ffeab31db946d677ba23c1e7ebd853487e80a1b))

Contributors: @baptistejamin, @Dsaquel, @johnsoncodehk, @KazariEX, @liangmiQwQ

## 3.2.4 (2026-01-26)

### language-core

- **feat:** place plugin configs under `ctx.config` and support type annotation via generics ([b2d5e31](https://github.com/vuejs/language-tools/commit/b2d5e318811d7c63073ccb13908ce252f8d23364))

### workspace

- **chore:** publish to npm with OIDC ([b826171](https://github.com/vuejs/language-tools/commit/b8261717b6a1c2bb7072259cbd096ae4a0b33a43))

Contributors: @ghiscoding, @KazariEX

## 3.2.3 (2026-01-23)

### language-core

- **feat:** support configuration for language plugins ([afc069e](https://github.com/vuejs/language-tools/commit/afc069eeb3a4d299f7276830dbbf45cf74ccef80))
- **fix:** infer object keys as string if they do not extend string ([4ca24b6](https://github.com/vuejs/language-tools/commit/4ca24b66a2f91cf4742bac89c40cf771bd89fbb3))
- **fix:** avoid `defineModel` breaking the AST in `lang="js"` ([a522afa](https://github.com/vuejs/language-tools/commit/a522afaecc5328b12d59dee01731e6e3d5c90e10))
- **fix:** avoid `yield*` on strings, and use the builtin method from `@vue/shared` to check builtin directives ([0aa74d1](https://github.com/vuejs/language-tools/commit/0aa74d11c2be5e0863f992e8533ea1fe3a5b6316)) ([e40f116](https://github.com/vuejs/language-tools/commit/e40f1165da9b228db0c5f831ce519ffe39ff8b92))

### typescript-plugin

- **feat:** correct rename behavior on same name shorthands in template ([506e5ab](https://github.com/vuejs/language-tools/commit/506e5ab84e113fed726ae530d68d4dcb7b61b112))
- **fix:** only forward quick info for original results without tags ([601176e](https://github.com/vuejs/language-tools/commit/601176ef99616d916f4805ead04de22ceb12d6c3))

### vscode

- **fix:** correct indent for `<style>` and `<script>` tags ([e76cf2e](https://github.com/vuejs/language-tools/commit/e76cf2e05246ff9e65bc974ed5021f028e922f83))

Contributors: @KazariEX, @serkodev

## 3.2.2 (2026-01-06)

### language-core

- **fix:** correct code features on `v-bind` shorthands of special attributes ([a5b6635](https://github.com/vuejs/language-tools/commit/a5b66358d09e457f06e7ec1b2382d5b67f0fed8c))

### language-service

- **feat:** strip `=""` for boolean props completion edits ([f1314ef](https://github.com/vuejs/language-tools/commit/f1314eff7ccaccfc6ff92b7fcdae01ac947a7cff))
- **fix:** avoid duplicate directive modifiers in completion ([b7244e1](https://github.com/vuejs/language-tools/commit/b7244e1c68daa0761c0ea0e901c4b8e8f19aae2c))

### typescript-plugin

- **fix:** only forward quick info and suggestion diagnostics for setup bindings ([5f2d2db](https://github.com/vuejs/language-tools/commit/5f2d2dbf75e1caccd13bd9f42c6803f6aff866a7))

### language-plugin-pug

- **feat:** accurate Pug shorthand mapping ([c97cf7d](https://github.com/vuejs/language-tools/commit/c97cf7d9a5482a79355a530727c4e3c84d3bd1b4))
- **fix:** pre-map HTML to Pug offset attribute ([8fdfe99](https://github.com/vuejs/language-tools/commit/8fdfe99deb9869284fbcd45fc61de0e3aedb6c0a))

Contributors: @KazariEX, @johnsoncodehk

## 3.2.1 (2025-12-22)

### language-core

- **fix:** infer array type in `v-for` ([ad127fc](https://github.com/vuejs/language-tools/commit/ad127fc3299f31890b56402098c9fe7acdb2105f))
- **refactor:** remove `__VLS_InternalProps` ([2e0e5e0](https://github.com/vuejs/language-tools/commit/2e0e5e0384085b48f36d9eb85a0d82154b6346ee))

### language-service

- **feat:** only show shorthand props when no prefix is typed ([5f326e2](https://github.com/vuejs/language-tools/commit/5f326e2363084f0d00f8c3323125eccbd436ab5d))

### component-meta

- **fix:** skip schema resolution correctly when `option` is `false` ([719f1bc](https://github.com/vuejs/language-tools/commit/719f1bc4c112889cbcc40baa419e870807524ec6))

### component-type-helpers

- **fix:** add the missing tsconfig reference so the package is built and published ([e36fcbd](https://github.com/vuejs/language-tools/commit/e36fcbdd0aef916f6d43a68677086c115edc719b))

Contributors: @johnsoncodehk, @KazariEX, @serkodev

## 3.2.0 (2025-12-20)

### language-core

- **feat:** revert overcorrection of `v-for` type inference ([e0fb9e8](https://github.com/vuejs/language-tools/commit/e0fb9e88449344568e5f3c779990ec6ae2ca4f7f))
- **feat:** align `v-for` key type with `Object.keys` ([1159f1e](https://github.com/vuejs/language-tools/commit/1159f1e61ed8a00b61ac9da83fe6ff2c15173d27))
- **feat:** narrow component and directive types ([40dd226](https://github.com/vuejs/language-tools/commit/40dd226e0937ebce2bcc64b8a1f60fe862a9a15a))
- **feat:** support `<!-- @strictTemplates -->` magic comment ([4277ab6](https://github.com/vuejs/language-tools/commit/4277ab6168adaf5bc55dfbffce3cbb176475bb4d))
- **fix:** correctly resolve `<script src="">` ([145ee73](https://github.com/vuejs/language-tools/commit/145ee73bf672570ecf840b486a778e1a41fefb29))
- **fix:** preserve template slot wrappers during `createIfBranch` ([35e2c5a](https://github.com/vuejs/language-tools/commit/35e2c5a16aea4a1393ffd231735013577835fe58))
- **fix:** include end tag locations when renaming global components ([d1e7568](https://github.com/vuejs/language-tools/commit/d1e756804b824cd211fac823bf237df4340dc851))
- **refactor:** replace dynamic types generation with static files ([f498667](https://github.com/vuejs/language-tools/commit/f49866762bb54c46ac3d7319d3f996341c6bc888))
- **refactor:** improve Vue version detection and plugin resolution ([0722817](https://github.com/vuejs/language-tools/commit/07228170cccade8fe3fd9eb205559c87e7b5248a))

### language-service

- **feat:** rich hover message ([a202bc7](https://github.com/vuejs/language-tools/commit/a202bc7e73025fd44f01ae7e820dc015d2040feb))
- **feat:** support markdown JSDoc for rich hover message description ([3417c37](https://github.com/vuejs/language-tools/commit/3417c375c057ea126e61ef3cb081499cf2ca54ff))
- **chore:** adjust rich hover message title layout ([21616fe](https://github.com/vuejs/language-tools/commit/21616fe5eb22effed411e45a4594c35b650368d1))

### component-meta

- **feat:** add `tags` to slots and exposed ([a144b6b](https://github.com/vuejs/language-tools/commit/a144b6b710e8b90c085de3bbfc2e9d6fd1a02ac9))
- **feat:** filter out irrelevant properties from `exposed` ([232665d](https://github.com/vuejs/language-tools/commit/232665dfc0f8efda7b8a46997e953d80afe9a031))
- **refactor:** redundant logic between deduplication and language-core ([3af4903](https://github.com/vuejs/language-tools/commit/3af49035dbb9c229ba54a0c5a8bfa7be42de1111))
- **refactor:** de-dependency from component-type-helpers ([09fce04](https://github.com/vuejs/language-tools/commit/09fce0432283917418e4b2e7e47d36068d29e386))
- **refactor:** search prop defaults with symbol declarations ([bb235b6](https://github.com/vuejs/language-tools/commit/bb235b68f395daba38af7c4c6c8d7b70bdab0707))
- **refactor:** deprecate "noDeclarations" and "forceUseTs" options ([f4979cd](https://github.com/vuejs/language-tools/commit/f4979cde31da84b3a0d4234cf66c0bfe15a04186))

### component-type-helpers

- **refactor:** remove `ComponentType` helper ([19a81d4](https://github.com/vuejs/language-tools/commit/19a81d4667b3dbd09b74fdd1d6dc1523bb02f36e))

### typescript-plugin

- **feat:** include leading dot when finding references to CSS classes ([660439d](https://github.com/vuejs/language-tools/commit/660439db88b20e9363f08447dc747bda8b2aee74))
- **fix:** missing module error after file rename ([0f16db8](https://github.com/vuejs/language-tools/commit/0f16db8e2a169c666d650cdd8922397f362aa9ff))
- **fix:** prioritize non-warning completion entries over warning ones (#5847) ([7928a2d](https://github.com/vuejs/language-tools/commit/7928a2d66a975d0c8f7329b105b5efca771ac18f))
- **fix:** always pass rest parameters for future compatibility ([6d941b4](https://github.com/vuejs/language-tools/commit/6d941b4f64416b4e07fbb35ef014f53cd4233c31))
- **fix:** add nullish guards before accessing `ts.CompletionEntryData` ([e768518](https://github.com/vuejs/language-tools/commit/e76851828659137e47f303a086620023d3151fc8))
- **fix:** handle import type nodes in definition proxy ([01c1426](https://github.com/vuejs/language-tools/commit/01c1426974d92853b0dfb94bc6b15a66d9a7677a))
- **fix:** handle type imports in component auto-import ([45e994f](https://github.com/vuejs/language-tools/commit/45e994f1f18e8aa62f8dd735bb2d3123d5e9f274))

### vscode

- **fix:** Vue TS highlighting when trailing type alias is missing semicolon ([bb388d1](https://github.com/vuejs/language-tools/commit/bb388d1b025146f2ef25ba38072b03897af8b37d))
- **perf:** replace `fast-diff` with custom character-by-character alignment algorithm ([704b30a](https://github.com/vuejs/language-tools/commit/704b30a1db9b37acddc801f59717264adc5fd107))
- **refactor:** update Vue grammar scope name to "text.html.vue" ([784dd56](https://github.com/vuejs/language-tools/commit/784dd56026e07f1dadb9ef2498418eccbb3dee29))
- **test:** add test for embedded grammars ([3586b07](https://github.com/vuejs/language-tools/commit/3586b07cd5debb78debfb330ecb8831fbfe54ef8))

### workspace

- **chore:** update testing infrastructure ([4fbd087](https://github.com/vuejs/language-tools/commit/4fbd08748f70feb3c4a41fb908c66c88d277fc4e))
- **chore:** use tsgo in development ([0b0dd73](https://github.com/vuejs/language-tools/commit/0b0dd73404f142d75ef3255a22424099ecf46cf6))
- **chore:** reduce local dependencies and update workflows ([47498d1](https://github.com/vuejs/language-tools/commit/47498d1b89786ad9d3111029fd2ee37183d64ddb))
- **chore:** upgrade tsslint and vite to pre-release versions ([78f0ce8](https://github.com/vuejs/language-tools/commit/78f0ce8831716ead60de9551b3f655cb05e0f53f))
- **chore:** delete tests for Vue 3.4 ([27772e5](https://github.com/vuejs/language-tools/commit/27772e52b747e4400b13b885677999c2976b2326))

Contributors: @johnsoncodehk, @serkodev, @aj-dev, @KazariEX

## 3.1.8 (2025-12-09)

### language-core

- **fix:** restore default import bindings for template scope ([7d642d1](https://github.com/vuejs/language-tools/commit/7d642d193442d77050edfda6408a37330e36b302))
- **fix:** limit the range of parseDiagnostics checks ([4688357](https://github.com/vuejs/language-tools/commit/4688357a98101d5af148d2822275301f3e623d12))
- **fix:** avoid generating component options within the setup scope ([85c5cf0](https://github.com/vuejs/language-tools/commit/85c5cf092ad9cc3ec1ef3b3f8466ee824632754a))
- **fix:** fault-tolerant complex export expressions ([fe687a6](https://github.com/vuejs/language-tools/commit/fe687a63639a013d7776b2f0922f87a0a012923d))
- **perf:** dedupe component options generation ([b071638](https://github.com/vuejs/language-tools/commit/b0716386da76786c637f36b8391cec3491255ae0))

### language-service

- **feat:** add tsconfig-based document link support for Pug ([283e4f1](https://github.com/vuejs/language-tools/commit/283e4f10137439bd03df289bf1f20067cf969960))

### typescript-plugin

- **fix:** get `preferences` and `formatOptions` in tsserver ([8b9d74c](https://github.com/vuejs/language-tools/commit/8b9d74cab507a4781d3e61459f5f44b701eebf32))

### vscode

- **feat:** support formatting with a selected range ([f1a6b52](https://github.com/vuejs/language-tools/commit/f1a6b52b99a654eb3783bf137ac2205e42ec0f62))
- **feat:** support multiline attribute for `<script>` and `<style>` tags ([3a84ff6](https://github.com/vuejs/language-tools/commit/3a84ff602e336316e11f4e83abfaa9d7ef909ff6))

Contributors: @johnsoncodehk, @serkodev

## 3.1.7 (2025-12-08)

### language-core

- **feat:** cache virtual code by `scriptId` ([b05c012](https://github.com/vuejs/language-tools/commit/b05c0123fb3525622103db826bad5ca3177b2a9a))
- **fix:** avoid invalid `__VLS_Slots` generation and generate the script separator on demand ([9608709](https://github.com/vuejs/language-tools/commit/9608709b12e5a67b8c2457d75705b0eaddd03fb4)) ([c65e5a5](https://github.com/vuejs/language-tools/commit/c65e5a5bf3b47a401b2129ad5451998d691b4a66))
- **fix:** avoid using the `Identifier.text` property ([4a947ef](https://github.com/vuejs/language-tools/commit/4a947ef450df169287142364f85727177ed242e6))

### workspace

- **feat:** add typescript services types lint rule ([d245142](https://github.com/vuejs/language-tools/commit/d245142725c97a13d49fd4435ed56ab1d3e48245))

Contributors: @johnsoncodehk, @serkodev

## 3.1.6 (2025-12-06)

### language-core

- **fix:** `Prettify<T>` caused generic props to be inferred as `unknown` ([adeba0a](https://github.com/vuejs/language-tools/commit/adeba0a746f3fa5a058733388a563dff754394b4))
- **fix:** infer the `$el` type for generic components using `inferComponentDollarEl` ([54a19d4](https://github.com/vuejs/language-tools/commit/54a19d46f12e93bf1fc55b6c2a98a9ce5794dd15))
- **fix:** ensure `<script>` content generates before `<script setup>`, and generate `__VLS_TypePropsToOption` on demand ([15c3005](https://github.com/vuejs/language-tools/commit/15c30055f14736f7e664dff9d59a2f6f1a26e823)) ([2f2352d](https://github.com/vuejs/language-tools/commit/2f2352db84effb998b26636c7010e20342efa117))
- **fix:** support `v-bind="$attrs"` navigation when `inferTemplateDollarAttrs` is disabled ([d747456](https://github.com/vuejs/language-tools/commit/d7474566e8f1c4edd49023c634e638c280b57433))
- **fix:** generate `{}` instead of its string value for `style="..."` ([97c239d](https://github.com/vuejs/language-tools/commit/97c239dd757289b5481f35d5aecd4179d311ca7b))
- **fix:** completion for the second scoped class name ([9fc27c5](https://github.com/vuejs/language-tools/commit/9fc27c5b56d9cf3e6abf4d74030564c7bd9c98ff))
- **fix:** remove the `bypassDefineComponent` hack for better JS support ([14f63fd](https://github.com/vuejs/language-tools/commit/14f63fda91b176ee855f2be3e3b7df73f4689e0d))
- **fix:** add compatibility for the `vapor` attr ([b2ebfe0](https://github.com/vuejs/language-tools/commit/b2ebfe0834631603792fa797c02da3ccd18d1929))
- **fix:** ensure type consistency for optional boolean props ([b2ca816](https://github.com/vuejs/language-tools/commit/b2ca816fb9442daa795ab9dd37fe0322b54e5bba))
- **fix:** AST fault tolerance for key binding on template, and correct inheritance of combine tokens ([9f3d8cc](https://github.com/vuejs/language-tools/commit/9f3d8cc0cf2c795782eb0ea4a28742a12d4f1151)) ([97e5d01](https://github.com/vuejs/language-tools/commit/97e5d01507606071937b884110bf0e39d345574b))
- **refactor:** normalize the template AST, split style codegen and trim codegen options ([147c69a](https://github.com/vuejs/language-tools/commit/147c69accba237e26950d0c94d14be90e09a4253)) ([343743f](https://github.com/vuejs/language-tools/commit/343743f475a44e0cba88abdd3412d9a74a866690)) ([f4a9c50](https://github.com/vuejs/language-tools/commit/f4a9c507b317c9fc4b710b28ba152a5029851235))
- **refactor:** remove legacy template ref navigation support and the `__VLS_unref` helper ([748a658](https://github.com/vuejs/language-tools/commit/748a658e68ed0cb20ffa525f8df13adcc8984d9f)) ([05dd36a](https://github.com/vuejs/language-tools/commit/05dd36a617fbe1699d58371018aefb7d915878d1))

### language-service

- **feat:** enhanced component auto import ([15cc24e](https://github.com/vuejs/language-tools/commit/15cc24e74a70f11897605633320edfd48223e1ae))
- **fix:** format components with HTML void-element names ([52e3d5e](https://github.com/vuejs/language-tools/commit/52e3d5ecc1c71ce790d357466da52ba7315b5bf4))
- **fix:** properly handle the promise when resolving CSS links ([07db66a](https://github.com/vuejs/language-tools/commit/07db66a23f57842622c21b55972cacfeb071d0c3))
- **fix:** skip `const props =` completion in StringLiteral ([4a16e57](https://github.com/vuejs/language-tools/commit/4a16e575015446f7ba67f82266827771d417ec24))

### component-meta

- **feat:** add component name and description fields ([a1b8b71](https://github.com/vuejs/language-tools/commit/a1b8b71e49befbb928ea340f9e20a2eee349fbc6))
- **refactor:** deprecate the `rawType` and `__internal__.tsLs` fields ([487dc29](https://github.com/vuejs/language-tools/commit/487dc29ec82923676bb028f933e8e5f919fa5e2a))

### typescript-plugin

- **feat:** map JSDoc information from `<script setup>` ([732cb86](https://github.com/vuejs/language-tools/commit/732cb8673acb3d9c487ef74b20f77b6e9e26c67a))
- **feat:** add support for the template "Add Import" quick fix ([b8503cd](https://github.com/vuejs/language-tools/commit/b8503cdb0b922427caf7e0ff874d6e956f57a12e))
- **fix:** add nullish guards before accessing `ts.CompletionEntryData` ([e768518](https://github.com/vuejs/language-tools/commit/e76851828659137e47f303a086620023d3151fc8))
- **fix:** resolve the component type without `__VLS_components` ([b6254ec](https://github.com/vuejs/language-tools/commit/b6254ec47c617b498e4033b6d372c7081f04dfaa))

### vscode

- **feat:** add settings to enable per-block formatting ([56ae259](https://github.com/vuejs/language-tools/commit/56ae259dbf4c3d1dd07cf73097b06363114d50bb))
- **feat:** support the tsdk path for Eclipse Theia ([5bf90db](https://github.com/vuejs/language-tools/commit/5bf90db643405c942042d3c03ec3db97d443c6b3))
- **fix:** patch `isTypeScriptDocument` for VSCode ([0c80460](https://github.com/vuejs/language-tools/commit/0c804608fbf264db9f09ef8d60d188a91bd1b78c))
- **fix:** handle a leading `<` as an operator in SFC scripts ([1ab9928](https://github.com/vuejs/language-tools/commit/1ab99281bd1057e96cb5134971aa76341f44f362))

Contributors: @johnsoncodehk, @serkodev, @KazariEX, @RayGuo-ergou

## 3.1.5 (2025-11-23)

### language-core

- **fix:** `defineModel` for generic component types ([5d841f4](https://github.com/vuejs/language-tools/commit/5d841f4209fef36314f77e2cd057fafd57cce02a))
- **fix:** avoid a `vue-tsc` crash during single file checks ([11a448c](https://github.com/vuejs/language-tools/commit/11a448c419e4dcacf7d7263c78d72029202eb190))
- **fix:** dispose virtual code correctly ([060e8fa](https://github.com/vuejs/language-tools/commit/060e8fa89d378fc90fa731ff61be3b820fac4be5))
- **fix:** get updated template content from the correct source, and dedupe single root element types ([b38301d](https://github.com/vuejs/language-tools/commit/b38301d6250a4dfa114d52747b0c80129f03ed0d)) ([45557c9](https://github.com/vuejs/language-tools/commit/45557c9b63cf9d6184025fa8b63da1fc70527797))
- **fix:** do not generate variable accesses for template refs used in `v-bind` shorthand, and remove special codegen logic for the `style` attribute ([26b464f](https://github.com/vuejs/language-tools/commit/26b464f1c0e3439b367246d3ec9c793cb59cda0e)) ([41f1ffc](https://github.com/vuejs/language-tools/commit/41f1ffcd2f090aef6addd0c4955d629f0b9514ac))
- **perf:** skip unnecessary runtime codegen steps ([4a9932c](https://github.com/vuejs/language-tools/commit/4a9932c531cec8c23b7d5d1e6f24bbb113b838b5))

### language-service

- **feat:** support tsconfig path alias resolution for document links ([d007a9c](https://github.com/vuejs/language-tools/commit/d007a9c98826348ff8b7d45fd4a40d3505b1e3de))

### language-server

- **feat:** add `serverInfo` to the initialized result ([0b8a880](https://github.com/vuejs/language-tools/commit/0b8a8803d56a5c18f224590efa15e8319b5f3ea2))

### vscode

- **fix:** correct highlighting of tags starting with `template` ([d937a84](https://github.com/vuejs/language-tools/commit/d937a84e41bdf3b64b6f0330dc2ddf1e3240c09d))

Contributors: @KazariEX, @serkodev, @kada49

## 3.1.4 (2025-11-16)

### language-core

- **fix:** report the unused `@vue-expect-error` directive on components with loose props checks, including in `v-else` branches ([6646704](https://github.com/vuejs/language-tools/commit/66467047ab3fe652140e24200e20cdbc9659b7b4)) ([f66d3d1](https://github.com/vuejs/language-tools/commit/f66d3d18f5d2fd7feab8ec0338254c146c17ee93))
- **fix:** respect directive comments before `v-else` ([2abec30](https://github.com/vuejs/language-tools/commit/2abec30f3a0d75a6ddda10537320f9f9d5bd1898))
- **refactor:** re-implement component references by codegen ([6ccf06c](https://github.com/vuejs/language-tools/commit/6ccf06c58bae28cf94d7ba77c484e1ed8160d90c))

### language-service

- **fix:** prevent auto-insertion of html snippets in template interpolation, and correct the HTMLDocument structure ([4a89b6e](https://github.com/vuejs/language-tools/commit/4a89b6e8e9ad0951e18fa083a3de3f0fb31f3236)) ([66b6332](https://github.com/vuejs/language-tools/commit/66b633206c3314e235a39c8819f7418c86362372))

Contributors: @serkodev, @johnsoncodehk, @KazariEX

## 3.1.3 (2025-11-03)

### language-core

- **refactor:** generate `__VLS_elements` into global types and rename it to `__VLS_intrinsics` ([9a2857e](https://github.com/vuejs/language-tools/commit/9a2857e63430f2f50c0744fd2efc5ab715701f2f)) ([50a00f6](https://github.com/vuejs/language-tools/commit/50a00f678cfd69af2c03d5d9361013b9e28aeebb))

### typescript-plugin

- **feat:** allow triggering file references on `<template>` ([1e7fe05](https://github.com/vuejs/language-tools/commit/1e7fe05f6bdce74740b916a47975e8cce519cc75))
- **refactor:** remove the go to definition trick for auto imported components ([71115fb](https://github.com/vuejs/language-tools/commit/71115fbed08db8b294295733ffdf7549ee2cc0aa))

### vscode

- **fix:** correct syntax highlight in templates with `lang="html"` ([84f0aa5](https://github.com/vuejs/language-tools/commit/84f0aa558d6f45995fd00a47d45632fac84a3a2e))

Contributors: @KazariEX, @serkodev

## 3.1.2 (2025-10-25)

### language-core

- **fix:** fix a syntax error when `propTypes` has no elements ([426f8d5](https://github.com/vuejs/language-tools/commit/426f8d54c9aa36c4397f6cbe0c89f2077bd4a4ff))
- **fix:** omit defined emit props only ([d45228a](https://github.com/vuejs/language-tools/commit/d45228a288341bf2d7174e93c84955626a1c9850))

### component-meta

- **fix:** import type helpers by relative path ([8697068](https://github.com/vuejs/language-tools/commit/86970687ba78e8ac78325810640bc33a23687680))

### workspace

- **docs:** fix the `vue-tsc` broken link to the example boilerplate in `README.md` ([fd05a1c](https://github.com/vuejs/language-tools/commit/fd05a1c92c9af63e6af1eab926084efddf7c46c3))

Contributors: @RayGuo-ergou, @heyakyra, @johnsoncodehk

## 3.1.1 (2025-10-07)

### language-core

- **fix:** use component instance props as fallthrough attributes ([dbe8b53](https://github.com/vuejs/language-tools/commit/dbe8b537c55a17ed5e44ce04a255791eff89ea73))
- **fix:** tolerate non-literal export default ([5080fd9](https://github.com/vuejs/language-tools/commit/5080fd9d425f0e6f6145cac7eb690e5bec6169ca))
- **fix:** exclude the effect of comments on the root node ([a7e820a](https://github.com/vuejs/language-tools/commit/a7e820ab4eac1c3d069215688114511ec9813359))
- **fix:** do not report the unused error on `__VLS_export`, and replace markdown links after SFC block processing ([52a6fc4](https://github.com/vuejs/language-tools/commit/52a6fc466b8057cab0c223431b5ec0ca036dfee7)) ([9835ea7](https://github.com/vuejs/language-tools/commit/9835ea78a7418c58229bc8dc011f2ace0c4209e0))
- **refactor:** reimplement `writeGlobalTypes` without side effects ([335eca3](https://github.com/vuejs/language-tools/commit/335eca3911c5ca1c76803cf5a2380c06ef71389a)) ([c99b0ab](https://github.com/vuejs/language-tools/commit/c99b0ab2f540b60d5a1027466a09d43699ad0ee2))

### language-server

- **feat:** support the `--tsdk` command line arg ([77430b1](https://github.com/vuejs/language-tools/commit/77430b1795f9e49e7d66a11acdb58be2eb5cd993))

### component-type-helpers

- **fix:** remove deprecated `$scopedSlots` support for Vue 2 ([7f65ebb](https://github.com/vuejs/language-tools/commit/7f65ebb9aac07196e4845652612dd035513afe94))

### typescript-plugin

- **fix:** determine if a variable is `Ref` by the `RefSymbol` property ([49aa565](https://github.com/vuejs/language-tools/commit/49aa565410cc46df4721b14daa152be53741c7be))
- **fix:** place `__vue__` in the project instead of the program ([7a75463](https://github.com/vuejs/language-tools/commit/7a75463eb78ade79580b83bf82015c79364ac887))

Contributors: @KazariEX, @johnsoncodehk

## 3.1.0 (2025-09-28)

### language-core

- **perf:** drop internal components ([39eb65c](https://github.com/vuejs/language-tools/commit/39eb65cedde0d6170df8e8e27093074454614e5a))

### typescript-plugin

- **refactor:** move reactivity analysis logic to a separate typescript plugin ([9066601](https://github.com/vuejs/language-tools/commit/9066601e9ff166796389f1624ce44410f1df7ea9))

### vscode

- **feat:** update the welcome page ([e20d0c5](https://github.com/vuejs/language-tools/commit/e20d0c5fa1f25bfa6a2da21fa7f60d6d9bc0be65))
- **feat:** enhance custom Vue server path handling with user feedback ([507377c](https://github.com/vuejs/language-tools/commit/507377cee8ee2fa19982d321402d697ba74b5088))

### workspace

- **refactor:** drop Vue 2 support ([aaa1c68](https://github.com/vuejs/language-tools/commit/aaa1c68eab41b53a62a11767c7a290ac84e61626))

Contributors: @KazariEX, @johnsoncodehk

## 3.0.10 (2025-10-25)

### typescript-plugin

- **fix:** place `__vue__` in project instead of program ([7a75463](https://github.com/vuejs/language-tools/commit/7a75463eb78ade79580b83bf82015c79364ac887))

Contributors: @johnsoncodehk

## 3.0.9 (2025-10-07)

### language-server

- **feat:** support `--tsdk` command line arg ([77430b1](https://github.com/vuejs/language-tools/commit/77430b1795f9e49e7d66a11acdb58be2eb5cd993))

Contributors: @johnsoncodehk

## 3.0.8 (2025-09-23)

### language-core

- **fix:** initialize the properties of `VueVirtualCode` in the constructor ([9bfbfcc](https://github.com/vuejs/language-tools/commit/9bfbfcc650f1150bb238a9c2eeb9348f33b021b3))

### language-service

- **fix:** do not provide semantic tokens and document highlights for non-`file` scheme files ([f7bdeaa](https://github.com/vuejs/language-tools/commit/f7bdeaa7bb476df1fc8ff46c504d75c1869b0be9))

### typescript-plugin

- **perf:** redo the single-file language service for Reactivity Visualization ([3bfd059](https://github.com/vuejs/language-tools/commit/3bfd059f5c3dadb2b25e1a82f52480e9d74f97bb))
- **fix:** ensure the TS node corresponds to the mapping range ([7051894](https://github.com/vuejs/language-tools/commit/7051894571ccbe6430d67c6f16c4ce2377f4cd67))
- **refactor:** externalize the reactivity analysis logic ([cb6eef1](https://github.com/vuejs/language-tools/commit/cb6eef1e66e85b4b4c99a3d44d152bc1b2bba5b1))

### vscode

- **feat:** introduce the `vue.server.path` setting ([b274db2](https://github.com/vuejs/language-tools/commit/b274db264c1083275c5c04958292f406838a71eb))
- **fix:** patch `typescriptServerPlugin` languages without an FS hack ([a40c6d8](https://github.com/vuejs/language-tools/commit/a40c6d8c0ba7b2ae5fcf774098eda11242a49995))
- **fix:** normalize Reactivity Visualization ranges and flatten its decorators ([bd201b2](https://github.com/vuejs/language-tools/commit/bd201b2b98affb45ee0dac4f7864d586b59855ab)) ([ce82fac](https://github.com/vuejs/language-tools/commit/ce82facfcea64e0eb538f1276bdd6bc7a9fd5dcc))
- **feat:** adjust the reactivity visualization update interval ([743785b](https://github.com/vuejs/language-tools/commit/743785b55dd33e7a070d0aa9fe725c497bb867c6))

Contributors: @johnsoncodehk, @KazariEX

## 3.0.7 (2025-09-12)

### language-core

- **fix:** do not generate variables for builtin directives ([dfa4128](https://github.com/vuejs/language-tools/commit/dfa4128731a28009cee25f179ee3b991569e2c0a))
- **fix:** generate slot parameters in the same way as interpolation ([15f6feb](https://github.com/vuejs/language-tools/commit/15f6feb408ab01b23518d9dcfa891a1c1be2b5fb))
- **refactor:** transform template code features internally ([740fd20](https://github.com/vuejs/language-tools/commit/740fd20b2c90403f2aab133ca52aed532c8c0867))

### language-server

- **refactor:** reimplement Reactivity Visualization in the typescript plugin, and parse interpolations in the extension client ([b8cb0ac](https://github.com/vuejs/language-tools/commit/b8cb0ac472a17ce144cd22b6350a471b3061b764)) ([e6cf377](https://github.com/vuejs/language-tools/commit/e6cf37796e5b6add79e26e2c3c6b897061676a26))

### typescript-plugin

- **fix:** improve session handling and type safety in protocol handlers ([b96aa7c](https://github.com/vuejs/language-tools/commit/b96aa7c2c4653551bad198ba058fdd2b541434b2))
- **fix:** enable `responseRequired` in custom requests ([72a400e](https://github.com/vuejs/language-tools/commit/72a400ea3482519b5af98605a3d51d80eb7dfbb8))

### vscode

- **fix:** show the welcome page only when opening a Vue file ([3bcdd35](https://github.com/vuejs/language-tools/commit/3bcdd35d35fa91476483d258c5b7c0dfabc7d098))
- **refactor:** reimplement Focus Mode based on folding ranges ([541e112](https://github.com/vuejs/language-tools/commit/541e11204dc3058694bd82b6dc657a6177d4ecc7))
- **refactor:** set the delay of reactivity visualization updates to 250ms ([d56d7d6](https://github.com/vuejs/language-tools/commit/d56d7d6e3e29cb256fcb0bbdc57c3bc62abbd9f5))

Contributors: @johnsoncodehk, @KazariEX

## 3.0.6 (2025-08-20)

### language-core

- **fix:** wrap the `:class` expression with parens ([bfdbaf0](https://github.com/vuejs/language-tools/commit/bfdbaf0cd62b87298292408a2f8f45b5e780366b))
- **fix:** do not look for input files during evaluation of `vueCompilerOptions` ([b3a39de](https://github.com/vuejs/language-tools/commit/b3a39de86d46d96dc35e8b0e6f2049724b041c7a))
- **fix:** remove the non-strict `configFileName` default value ([56f1267](https://github.com/vuejs/language-tools/commit/56f12671bf617f6994218d5c9165efbf9610f11f))
- **refactor:** generate setup returns on demand ([882abc0](https://github.com/vuejs/language-tools/commit/882abc0726192574bf45f5b088820782b4d09206))

### language-service

- **fix:** skip document highlight from tsserver within element tags ([0154301](https://github.com/vuejs/language-tools/commit/015430124044c9667aa851ac30d10a213254f74b))

### component-meta

- **fix:** re-export `vue-component-type-helpers` to `lib/helpers` ([c211f3e](https://github.com/vuejs/language-tools/commit/c211f3e5da2fb8ffcca1d48de282d34810b31d0a))

### vscode

- **fix:** improve reliability of handling extension activation contention ([c742a1c](https://github.com/vuejs/language-tools/commit/c742a1c8d29365c7b103ba22716aa8c4a5980537))
- **fix:** revert Vue 2 versions in the `target` option ([b6aad73](https://github.com/vuejs/language-tools/commit/b6aad733315b4d86f6c6378dbc49448fe8e2a44d))
- **refactor:** remove the custom LanguageClient implementation ([abf45c4](https://github.com/vuejs/language-tools/commit/abf45c47c3b76ca37ce3468e567c384f57932d36))

### workspace

- **feat:** enable the `eqeqeq` rule ([4488f64](https://github.com/vuejs/language-tools/commit/4488f64f1e5ffc3858fe216677161b3adb26361c))

Contributors: @johnsoncodehk, @KazariEX, @gxres042

## 3.0.5 (2025-08-01)

### language-core

- **feat:** introduce `compileSFCStyle` to provide style related information ([4718cc2](https://github.com/vuejs/language-tools/commit/4718cc2ff30410bd7267850047fbdd3eeebc8626))
- **fix:** generate `modelModifiers` for an explicitly declared default model name ([0e0ffd9](https://github.com/vuejs/language-tools/commit/0e0ffd974b6642fe74e6ac634999941b9757031c))
- **fix:** remove local variable addition for the model `$event`, and simplify event codegen ([eea37a7](https://github.com/vuejs/language-tools/commit/eea37a7099c7b11e9fc7208d23d6e9863448df99)) ([12b863e](https://github.com/vuejs/language-tools/commit/12b863eee366db8e1f72db8c0af985d481e2cbf1))
- **fix:** enable the navigation code feature on directive modifiers ([0ceba6e](https://github.com/vuejs/language-tools/commit/0ceba6ec40aee6581f6c828513d388d5970ebf0b))
- **fix:** tolerance for an incomplete root template tag ([aa3531f](https://github.com/vuejs/language-tools/commit/aa3531f6e619e253b17592694b0ef5b9f765f229))
- **fix:** avoid references highlight of unrelated native element tags ([64f5da2](https://github.com/vuejs/language-tools/commit/64f5da224ca4681330ae0af40edfa8e7aa9aa54a))

### language-service

- **feat:** completion snippet for `v-for` ([5084123](https://github.com/vuejs/language-tools/commit/50841239eb0e2e44d35df43c363f4f8f1c467062))
- **fix:** more responsive `.value` insertion ([3e6393b](https://github.com/vuejs/language-tools/commit/3e6393b7ecce6f3307b1872e6a6aad5ec555017d))
- **fix:** only check `globalTypesPath` for FS files ([d407159](https://github.com/vuejs/language-tools/commit/d407159442b42bc3021b58834f829a83de3c571a))

### typescript-plugin

- **fix:** ensure all requests do not return void ([a2b2bb3](https://github.com/vuejs/language-tools/commit/a2b2bb36cd892c6db215234ade856195fd8f736b))

### vscode

- **fix:** handle fail tsserver requests to avoid a memory leak ([e3aa6d1](https://github.com/vuejs/language-tools/commit/e3aa6d1dd50bf8fa22fc765aa2a7ffe841254934))
- **fix:** make sure the extension is loaded immediately ([d80cfee](https://github.com/vuejs/language-tools/commit/d80cfee142fda34772286c1e4b7c35d92e9e7b38))
- **fix:** do not delay the execution of `restartExtensionHost` ([fba08b3](https://github.com/vuejs/language-tools/commit/fba08b394c33295699b0ac01cd4d45d344824a6c))
- **fix:** add `class` scope fallback for `component` semantic tokens ([dff519a](https://github.com/vuejs/language-tools/commit/dff519af4505d9935cbba80fe3ba5234571e23fa))

Contributors: @KazariEX, @johnsoncodehk

## 3.0.4 (2025-07-25)

### language-core

- **fix:** avoid clearing the global types path when local compiler options are present ([78fcfdd](https://github.com/vuejs/language-tools/commit/78fcfdd42827f95ccfb8e32e2a340a855c3843c6))
- **fix:** do not evaluate `skipTemplateCodegen` when exposing `$slots` ([7953154](https://github.com/vuejs/language-tools/commit/7953154cbd48624fd9cb2a6420e7c4b053d57da7))

### language-service

- **feat:** native completion experience for slot names ([2435873](https://github.com/vuejs/language-tools/commit/2435873dc4c09fbf5394d96c083b2c2d18ecd8b6))
- **feat:** check casing when dropping a component into the template ([2d41b9d](https://github.com/vuejs/language-tools/commit/2d41b9d5c1ec20955fbb8384cc689e6c6edefd56))
- **fix:** correct kind and order of component completion items ([7b55e64](https://github.com/vuejs/language-tools/commit/7b55e644815ed9a0a97377b7b3b58cd74f43fb03))

### component-meta

- **fix:** filter events out of props ([c964b32](https://github.com/vuejs/language-tools/commit/c964b327c4215ead6f18e4dfaddc5e12ab90e91e))

Contributors: @KazariEX, @Akryum

## 3.0.3 (2025-07-18)

### language-core

- **fix:** do not spread the exposed object ([945a6cd](https://github.com/vuejs/language-tools/commit/945a6cd90266499d924f81cfa8826299a4ff7905))
- **fix:** find `node_modules` based on the file's directory ([4df0f6a](https://github.com/vuejs/language-tools/commit/4df0f6aa57981d224a4ebd4d26bc97fb00a47a01))

### tsc

- **refactor:** return the result of `runTsc` ([e1095ed](https://github.com/vuejs/language-tools/commit/e1095ed38b8a67f2b58229f16f48ebf4c99b1eee))

### vscode

- **fix:** prompt manual reload in remote envs ([5023ecf](https://github.com/vuejs/language-tools/commit/5023ecf6547fa9cbb692170dfc48c0c32103ea4d))

Contributors: @KazariEX, @escaton, @johnsoncodehk

## 3.0.2 (2025-07-18)

### language-core

- **feat:** introduce the `globalTypesPath` option for non-npm like environments ([9ad6714](https://github.com/vuejs/language-tools/commit/9ad6714a8be8fca0040947ffb970fffe3dba482f))
- **fix:** walk identifiers correctly within type nodes in interpolation ([ae5f778](https://github.com/vuejs/language-tools/commit/ae5f7784c09544b6b00d0198927374e0ec44746d))
- **fix:** infer the parameter type of union slots to be a union instead of an intersection ([abb5f2b](https://github.com/vuejs/language-tools/commit/abb5f2b6c4be384d1fef0e874a128500d2024d8e))
- **fix:** treat `<component>` without an `is` prop as a normal component ([028f573](https://github.com/vuejs/language-tools/commit/028f5731fe0c6ae74f50d3eab42a50718f8f0148))
- **fix:** avoid early access to local types to skip unnecessary type generation ([c022037](https://github.com/vuejs/language-tools/commit/c02203757beb808b860418de1ac96ae6a6e7bacc))
- **fix:** only keep the navigation code feature on a static `name` value of `<slot>` ([ed487f6](https://github.com/vuejs/language-tools/commit/ed487f67e233eaa354f7c22ec43dffb0f035d745))
- **fix:** generate a placeholder comment instead of a fake reference, and avoid a redundant increment of block variable depth ([9f0aaee](https://github.com/vuejs/language-tools/commit/9f0aaee3ae06790e195e6e919f089c97b813b396)) ([08269b1](https://github.com/vuejs/language-tools/commit/08269b17dd3df78b2ed5ebf2979c6e98793ca63b))
- **fix:** do not set the template lang to `md` for markdown ([0d5c7eb](https://github.com/vuejs/language-tools/commit/0d5c7eb3d62c437fa84f44aeaa5bc49f8e26b7bd))
- **revert:** type support of slot children ([259eea1](https://github.com/vuejs/language-tools/commit/259eea169839ab6cf7bb0895d276f5151f04343d))

### language-service

- **fix:** re-implement twoslash queries in script, and correct their position calculation ([0ee2d15](https://github.com/vuejs/language-tools/commit/0ee2d1552243174fade1b8af04fb33d1332386d0)) ([9ab8556](https://github.com/vuejs/language-tools/commit/9ab855601f6ab12150f39d3459a938c330fe1015))

### language-server

- **feat:** forward tsserver's semantic tokens via the language server ([0e917c6](https://github.com/vuejs/language-tools/commit/0e917c601bddfa748be072f409a4c37cbe6985ab))
- **fix:** find the closest dependency handler as effect ([559c51e](https://github.com/vuejs/language-tools/commit/559c51e43acfeb277b53d92cf68b0fb0b4a9e87b))
- **fix:** add `allowJs` to the reactivity analyze host ([5ee3ef6](https://github.com/vuejs/language-tools/commit/5ee3ef66ad6e9b3bea4049eedf755291da4522ea))

### typescript-plugin

- **fix:** exclude items of kind `module` from template completion ([7462fa9](https://github.com/vuejs/language-tools/commit/7462fa9b582d25845ccb9ce17a048d2711e9165a))

### vscode

- **fix:** correct syntax highlight of control directives ending with `/` or `)` ([68d98dc](https://github.com/vuejs/language-tools/commit/68d98dc57f8486c2946ae28dc86bf8e91d45da4d))
- **fix:** remove the `colorizedBracketPairs` config for plaintext ([3000a93](https://github.com/vuejs/language-tools/commit/3000a931f204fc392def6ecd520ecf93c52a5cf8))
- **fix:** make sure tsserver loads `@vue/typescript-plugin` last ([34b5dd2](https://github.com/vuejs/language-tools/commit/34b5dd24c42cc269af81a0ce0a61cda9d43f7bfe))
- **fix:** use the original webview panel api instead of `useWebviewPanel` ([5b47f4f](https://github.com/vuejs/language-tools/commit/5b47f4f57332eade40e575e4ba537855a757f3fb))
- **refactor:** make welcome page code public and add premium feature settings ([32f91d4](https://github.com/vuejs/language-tools/commit/32f91d4fe712a042bed7d6f9aa1e41badf8db0c4)) ([d91bc24](https://github.com/vuejs/language-tools/commit/d91bc24b910f01be3d96e9255939033516116e66))

Contributors: @KazariEX, @johnsoncodehk

## 3.0.1 (2025-07-02)

### language-core

- **fix:** remove the calculation logic of element inner loc ([74c9c85](https://github.com/vuejs/language-tools/commit/74c9c850cc864daaf79635382ff3c07c04855c89))

### vscode

- **fix:** correct syntax highlight of `v-else` ([2536006](https://github.com/vuejs/language-tools/commit/25360064e2ff29a41824c7d0d233f5e3ea805695))
- **docs:** update Russian translation for the VS Code extension ([b809045](https://github.com/vuejs/language-tools/commit/b809045c97869d5e3d60ed323b3fa4020224acb4))

### workspace

- **chore:** update volar to 2.4.17 ([8540bef](https://github.com/vuejs/language-tools/commit/8540bef1cf8b8ad16dc94c02e2142b9e520a1633))

Contributors: @KazariEX, @AndreyYolkin, @johnsoncodehk

## 3.0.0 (2025-07-01)

### language-core

- **feat:** introduce the `strictVModel`, `strictCssModules` and `globalTypesPath` options ([1b74d13](https://github.com/vuejs/language-tools/commit/1b74d13a99be77da2cc9ca7027328ac9ab20a4cb)) ([48b7d52](https://github.com/vuejs/language-tools/commit/48b7d52726910f865ca8cb7680e850af592412b8))
- **feat:** resolve external stylesheets ([0f2e0b8](https://github.com/vuejs/language-tools/commit/0f2e0b82fca2d6fff95f8f57b81d9cd49109d040))
- **feat:** support navigation of events with `v-on` syntax, and document links for template refs ([638b949](https://github.com/vuejs/language-tools/commit/638b9495a4a1e0f6cbc8daf2ef0862689cde99e0)) ([7c2618e](https://github.com/vuejs/language-tools/commit/7c2618eaba6372956da06dc80502030c440c4dc5))
- **feat:** type support of slot children ([4bde3e1](https://github.com/vuejs/language-tools/commit/4bde3e1c074e8df5b856aa34d55bf62a20136dcf))
- **fix:** correct type inference and codegen for template expressions, refs, slots, models and props ([d782f70](https://github.com/vuejs/language-tools/commit/d782f7099f58a1368c2918c4383be2a939982ab0)) ([3055a38](https://github.com/vuejs/language-tools/commit/3055a38828b398533342faec6edcf1e71704dfc8)) ([f568869](https://github.com/vuejs/language-tools/commit/f5688693ef529d75a2c80bf8330b3e7c77593f5e)) ([ca80050](https://github.com/vuejs/language-tools/commit/ca800506da46360c8c16fae219e4079172fcd398)) ([a7b5649](https://github.com/vuejs/language-tools/commit/a7b5649ab4957cd2228f4bbc9205b2008bff58a2))
- **fix:** correct codegen for auto imports, `src` paths and `useCssModule`/`useTemplateRef` code features ([59be4fd](https://github.com/vuejs/language-tools/commit/59be4fd2a801b8130bfb8b4a5e0496ba88b6fd3f)) ([32c3f28](https://github.com/vuejs/language-tools/commit/32c3f28bfac3ae8604a7bcebabb33eab40d2a5b6)) ([28308b4](https://github.com/vuejs/language-tools/commit/28308b4f76cc80c7632f39ae7e0944f1889661a2)) ([9b750ed](https://github.com/vuejs/language-tools/commit/9b750ed477a5d946cfdb43fe602d7e5ecb71f726))
- **fix:** avoid unrelated virtual code recomputes on style and template change, and cache inline TS ASTs during full updates ([882928a](https://github.com/vuejs/language-tools/commit/882928a2f026303c11164aa09d41fa239101347b)) ([073a7cb](https://github.com/vuejs/language-tools/commit/073a7cb3bb823479ae5e9bff52850f529714571d)) ([a1580f6](https://github.com/vuejs/language-tools/commit/a1580f64dc171251d9789315526d2945500d0e9f))
- **fix:** prevent global types generation in declaration files and eager inference of slot props from generics ([03a6d52](https://github.com/vuejs/language-tools/commit/03a6d52eefe0846b65a1b050d4425a0e229daa6d)) ([860ffca](https://github.com/vuejs/language-tools/commit/860ffca1ba0d049b79d2d3ee9732b4b9d30aef37))
- **fix:** improve fault tolerance for unsupported script languages and flatten plugins ([58f1cda](https://github.com/vuejs/language-tools/commit/58f1cdaeff34d4e40d19aa8440c86ee24fca6dc5)) ([67532b1](https://github.com/vuejs/language-tools/commit/67532b14460b7d67de1815e2e6a58891a3d71012))
- **fix:** hoist export declarations from generic script blocks, and use `var` for the hoisted `attrsVar` ([1d5883e](https://github.com/vuejs/language-tools/commit/1d5883e012b27c2e527e8743964fef5f903f33de)) ([9602589](https://github.com/vuejs/language-tools/commit/960258902156e6cdac885143ef61e5ceffdae481))
- **fix:** drop `undefined` from optional prop types with default in templates and `Prettify<T>` generic inferencing ([7c53715](https://github.com/vuejs/language-tools/commit/7c5371548279b126a5d003cd0b6bc7bb296367c5))
- **refactor:** drop `defineProp` support ([14ec3d8](https://github.com/vuejs/language-tools/commit/14ec3d8eef6102f6044ccea9e355fa52172268ed))

### language-service

- **feat:** autocomplete for props with union type ([9df70b9](https://github.com/vuejs/language-tools/commit/9df70b9fcf67736bc5c530f45a97428fc10ae986))
- **fix:** do not provide required props inlay hints for intrinsic elements, and exclude `data-` attribute completion from SFC level nodes ([1b25cb6](https://github.com/vuejs/language-tools/commit/1b25cb6047ff113916486907ea446de44639aa40)) ([c23b332](https://github.com/vuejs/language-tools/commit/c23b332136807060260e5db45b054c8363a2755b))

### component-meta

- **fix:** only exclude vnode events from props and attach namespace prefix correctly ([27499c7](https://github.com/vuejs/language-tools/commit/27499c7ff8c1a7872ebe2a09ed55da87bbd37769)) ([2a1a9b2](https://github.com/vuejs/language-tools/commit/2a1a9b29e4b4a68ed7feec3a8d2f9d522c607d2a))
- **fix:** update event type representation to include array notation ([0e4b411](https://github.com/vuejs/language-tools/commit/0e4b4116742ab1fa0fcd6babf27e83c765e2c06f))
- **refactor:** use type-helpers as a peer dependency ([4b8a4a2](https://github.com/vuejs/language-tools/commit/4b8a4a22c6e598bb05cccc64c5a4384a6224e56d))

### component-type-helpers

- **feat:** add the `ComponentAttrs` type for attribute extraction ([221c641](https://github.com/vuejs/language-tools/commit/221c641f61ae09a8bb18ab7c595872045f6f4dc0))

### typescript-plugin

- **feat:** skip declaration files in goto component definition ([a7ac323](https://github.com/vuejs/language-tools/commit/a7ac3237d8efddf8a7de1f661eef107e594a7cc0))
- **fix:** filter completion items of macros and global variables in templates and styles ([f64cbba](https://github.com/vuejs/language-tools/commit/f64cbba4b8a25a61a6dd074b3e267257570ff72c))

### vscode

- **feat:** communicate with tsserver based on request forwarding ([691715f](https://github.com/vuejs/language-tools/commit/691715f2eb820092d799c1f923200692e5c2e36d))
- **feat:** add support for the `typescript.sortImports` and `typescript.removeUnusedImports` commands ([59f8126](https://github.com/vuejs/language-tools/commit/59f812654d3c921356179006c6027aefe99596da))
- **feat:** i18n support of configurations and commands with `zh-CN`, `zh-TW`, `ru` and `ja` ([cecf83c](https://github.com/vuejs/language-tools/commit/cecf83c70b9e37f66fa623c8e34b53e716abecfb))
- **fix:** handle the `typescript-language-features` module loading race condition ([32c9336](https://github.com/vuejs/language-tools/commit/32c93365929193efdf40671667189d34b940eb72))
- **refactor:** remove hybrid mode configuration, the doctor, and the split editor and virtual files features ([dac1089](https://github.com/vuejs/language-tools/commit/dac10895ef58fbc429ca74b06acc8cf81d38f935)) ([505a669](https://github.com/vuejs/language-tools/commit/505a669292eb04609680829bdc37223dbf30fbc8)) ([96b621a](https://github.com/vuejs/language-tools/commit/96b621af419b39723ca4d39bbfdffda5b0e0429b)) ([61fc3ca](https://github.com/vuejs/language-tools/commit/61fc3cad64af3fd55594a947eef8d131039ce0f9))
- **refactor:** rename configuration keys from `complete` to `suggest` for clarity ([d494495](https://github.com/vuejs/language-tools/commit/d49449538788826cefa81e15266e7635b415d382))
- **chore:** change the display name to "Vue (Official)" ([8fbef72](https://github.com/vuejs/language-tools/commit/8fbef726719c71965ade61d2f5ab3b1d6873c6e8))

Contributors: @KazariEX, @johnsoncodehk, @alex-snezhko, @Dylancyclone, @RayGuo-ergou, @violet-miku, @zhiyuanzmj
