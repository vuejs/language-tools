# Grammar fixtures

Each `.vue` file here is tokenised with the Vue TextMate grammars and drawn (Dark Modern | Light Modern) to
`../__snapshots__/grammar/<same path>.svg`. The picture is the snapshot; to see every token's scope stack, run the
test with `GRAMMAR_SCOPES=1`: it writes `<same path>.scopes.txt` next to each picture (git-ignored, not compared).
Run it with `npm run test:grammar`; to rewrite the snapshots, run the test with `--test-update-snapshots` before the file name:
`node --test --test-isolation=none --test-update-snapshots --import ./scripts/strip-node-modules-types.mjs extensions/vscode/tests/grammar.spec.ts`. The test walks this
directory, so a new fixture is a new file; the update command above records its picture (a fixture without
one fails).

`host-html/`, `host-markdown/` and `host-pug/` hold files of another language: the host files the extension's injection
grammars reach (`.html`, `.md`, `.pug`). They are tokenised with the grammar VS Code opens that language with (the map
`hostScopes` in `../grammar.spec.ts`), and the Vue injections act on them as `injectTo` says.

## Layout

The directories follow what the grammar has to decide, from the outside in:

- `sfc/`: the block level. Which top-level thing a `<` starts (comment, custom block, embedded `lang`), and what
  surrounds the blocks.
- `script/`: `<script>` and `<script setup>`: the `lang` of the open tag, a multi-line or one-line tag, `generic`, where the block ends,
  and the two injections that fix up script bodies.
- `style/`: `<style>`: `lang`, multi-line open tag, `v-bind()` in CSS.
- `template/`: `<template>` with HTML in it: tag kinds, nesting, interpolation, comments, directives (one file per kind of
  directive), the `style` attribute, and `lang="html"`.
- `template-pug/`: the same decisions for `<template lang="pug">`, which uses another host grammar and another injection selector.

Rules for a file: one concern, named in plain words (no issue numbers); every line has a reason; cases go from the simplest
to the most involved. Content is valid Vue except where a line is the case itself (marked in the table).
The mdx injection has no fixtures: see "Not in the count".

| Fixture | What it guards | From |
| --- | --- | --- |
| `sfc/no-blocks.vue` | a file with no SFC block at all | #3861 |
| `sfc/comments.vue` | HTML comments between blocks, one line and several | new (#5327 fixed inline comments) |
| `sfc/custom-block.vue` | a custom block is plain text; a self-closing custom block | new |
| `sfc/custom-block-lang.vue` | `lang` on a custom block picks the embedded grammar (json, jsonc, json5, yaml, toml, graphql, gql, md, html, vue) | new |
| `script/plain.vue` | `<script>` and `<script setup>` without `lang` | #3861 (`basic.vue`) |
| `script/lang-js.vue`, `lang-jsx.vue`, `lang-ts.vue`, `lang-tsx.vue`, `lang-coffee.vue` | each script `lang` gets its grammar, incl. JSX (`class={{ 'foo': 123 }}`) | #3861; js and coffee are new |
| `script/single-line.vue` | a block opened and closed on one line, for every grammar that has a one-line rule (`<script setup lang="ts">const a = 1;</script>`) | #5861 |
| `script/open-tag-multi-line.vue` | attributes of the open tag on their own lines, with and without `lang`, content on the `>` line | #3999, #5830 |
| `script/generic.vue` | `generic="T"`, constraints that contain `<`, `,` and `extends`, defaults and `in` / `out` | #6406; defaults and `in` / `out` are new |
| `script/type-semicolon.vue` | a trailing `type a = 1` without `;` does not swallow the rest | #2060, #5853 |
| `script/leading-operator.vue` | a line starting with `<` is the operator, not a tag, in js, jsx, ts, tsx (`interface Foo` + `<T>` on the next line is the TS counterpart) | #4741, #5801 |
| `script/end-tag-in-string.vue` | where the block ends when a `</script>` sits inside a string: at that first `</script>`, as Vue's parser reads it (it reports `Invalid end tag` for the rest; the line is the case, not valid Vue) | #3861 |
| `style/plain.vue` | `<style>`, `scoped`, `module="classes"` with CSS | #3861 (`basic.vue`); `module` is new |
| `style/lang-css.vue`, `lang-scss.vue`, `lang-less.vue`, `lang-sass.vue`, `lang-stylus.vue`, `lang-postcss.vue` | each style `lang` gets its grammar (css, scss and less are drawn in colour; sass, stylus and postcss have no grammar in the test, so only their tags are) | #3861 (scss); the others are new |
| `style/open-tag-multi-line.vue` | attributes of the open tag on their own lines, for css, scss, stylus, less, postcss | #3999, #5830 |
| `style/v-bind.vue` | `v-bind(x)`, `v-bind('x')`, `v-bind("x")` in CSS and SCSS | new |
| `template/elements.vue` | plain HTML: nesting, void elements, attributes, self-closing | #3861 (`basic.vue`) |
| `template/capitalized-tag.vue` | a capitalised tag is a component; `/>` is not invalid; `>` inside an attribute value | #6065, #6073 |
| `template/component-tag.vue` | which tags are components: every name but the native tags of `@vue/shared` and `slot`, start and end tags | new |
| `template/namespaced-tag.vue` | `<A.B.C>` start, end and self-closing tags | #4623 |
| `template/tag-starts-with-template.vue` | `template-foo`, `template:foo`, `template.foo[0].bar` are not `<template>` (the dotted tag is not valid Vue) | #4770, #5755 |
| `template/nested-template.vue` | `<template>` inside `<template>` | #3861 |
| `template/slot-template.vue` | `<template #slot>`, `v-slot:`, with `v-if`, `v-else-if`, `v-for` | #6406 |
| `template/interpolation.vue` | `{{ }}`: one line, two per line, several lines | new |
| `template/interpolation-text-only.vue` | `{{ }}` directly under `<template>`, with no element around it | #6085 |
| `template/interpolation-after-nested-template.vue` | `{{ }}` after a nested `<template>` has closed | #6085 |
| `template/comments.vue` | comments in a template, over several lines | new |
| `template/comment-directive.vue` | `<!-- @vue-generic {…} -->` and `<!-- @vue-expect-error -->` above a component | new |
| `template/directive-event.vue` | `@event`, modifiers, with and without value (`@click`, `@click="{}"`, several statements) | #3861, #4482 |
| `template/directive-bind.vue` | `:prop`, `v-bind="{}"`, strings and arrays in the value, `:xlink:special.d` | #4482 |
| `template/directive-prop-shorthand.vue` | `.prop` shorthand | #3729 |
| `template/directive-slot.vue` | `#name`, `#name="props"`, `#` and `#="props"` | #4482 |
| `template/directive-control.vue` | `v-if`, `v-else-if`, `v-else`, `v-for` alone and together (the last line of the file is not valid Vue) | #5399, #5470, #5728 |
| `template/directive-dynamic-argument.vue` | `:[arg]`, `@[event]`, `v-a:[({a:1}).a].d` | #4482 |
| `template/directive-modifiers.vue` | `v-model.trim`, several modifiers | #4482 (`v-a.c.d`) |
| `template/directive-expression.vue` | `as`, `instanceof`, `typeof`, a method call on a string, inside a directive value | #4412 |
| `template/directive-as-cast.vue` | `as` and `satisfies` casts in directive values: each closing quote and the attribute after it | #6296, #6313 |
| `template/directive-unquoted-value.vue` | an attribute value without quotes | new |
| `template/directive-on-component.vue` | the same directives on `Child`, `my-comp`, `Component` | #6406 |
| `template/style-attribute.vue` | `style="..."`: declarations, a custom property, a stray `;` | #3861 (`inline-style.vue`); the custom property and the `;` are new |
| `template/style-attribute-quotes.vue` | `style` in double and single quotes, next to a `:style` binding | #6085 |
| `template/lang-html.vue` | `<template lang="html">` highlights directives and interpolation like the bare `<template>` | #5728 |
| `template-pug/elements.vue` | `h1.myClass(class=...)`, `h1#myId(...)` (#1826), nested `template` | #1826, #3861 |
| `template-pug/directives.vue` | the directive list of `template/` in pug attribute syntax | #4482, #5728 |
| `template-pug/style-attribute.vue` | `style="..."` in pug | #3861 |
| `template-pug/interpolation.vue` | `{{ }}` in pug text | new |
| `template-pug/script-and-style.vue` | `script.` and `style.` blocks are JS and CSS, with no directives in them (Vue ignores these tags in a template, they are the case) | #6417 |
| `template-pug/component-tags.vue`, `host-pug/component-tags.pug` | which tags are components in pug, by the rule of `template/component-tag.vue`: on a line at any depth, after `:`, in `#[…]`; not on a keyword line, in text, a comment or `v-pre`, nor the tag of a dot block (`Comp.`), whose name the pug grammar takes with its line | #6170 |
| `script/single-line-langs.vue`, `script/open-tag-multi-line-langs.vue`, `script/open-tag-multi-line-jsx.vue` | the one-line and multi-line open tag for every script `lang`, the close tag on the next line | new |
| `script/single-line-attrs-close-next-line.vue` | a one-line block with attributes whose `>` of the close tag is on the next line | new |
| `script/close-tag-after-code.vue` | `</script>` right after code on the last line, with a one-line and a multi-line open tag, for every `lang` | new |
| `script/generic-multi-line.vue`, `script/generic-next-line-quoted.vue` | `generic` over several lines, its value on the next line, in either quote, without quotes, a default `=` before the line end | new |
| `sfc/custom-block-langs.vue` | a custom block in a `lang` the test has no grammar for | new |
| `sfc/custom-block-lang-script-style.vue` | a custom block in each `lang` a `<script>`, a `<style>` or a `<template>` takes; one that leaves its last statement open (`type A =`) | new |
| `sfc/custom-block-lang-html-directives.vue` | directives and `{{ }}` in `<docs lang="html">` | new |
| `sfc/custom-block-open-tag-multi-line.vue` | a custom block whose open tag spans lines: the `>` on its own line, after the last attribute, followed by text; a self-closing tag with `/>` on a later line | new |
| `sfc/custom-block-close-tag-after-content.vue` | a custom block closed on the line of its last text: one line, and over several lines, with a one-line and a multi-line open tag | new |
| `sfc/custom-block-lang-open-tag-multi-line.vue` | a custom block (`json`) whose open tag spans lines, `lang` on the name's line, on a later line, before and after other attributes, with `/>`, the text on the `>` line | new |
| `sfc/custom-block-langs-open-tag-multi-line.vue`, `sfc/custom-block-langs-open-tag-multi-line-content-on-gt-line.vue` | every `lang` a custom block has a grammar for (html, vue, md, json, jsonc, json5, yaml, toml, gql, graphql) on a multi-line open tag: text on the next lines, and on the `>` line closed on that line or the next | new |
| `sfc/custom-block-langs-close-tag-after-content.vue` | the same `lang`s with a one-line open tag: the block on one line, and the close tag right after text on the last line | new |
| `template/script-in-template-type-open-tag-multi-line.vue`, `template/script-in-template-type-close-next-line.vue` | `<script type="text/x-template">` (and `text/html`) in the template with a multi-line open tag, or its `>` of the close tag on the next line | new |
| `template/script-in-template-open-tag-multi-line-one-line-body.vue` | a `type="module"` script in the template with a multi-line open tag and the body on one line | new |
| `template/directive-argument-pieces.vue`, `template-pug/directive-argument-pieces.vue` | an argument with a `v-` or `[…]` piece after `:`, `@`, `#` or `.` (`:a:v-b`, `:a[b]`, `:a.b:v-c`, `v-if:a[b]`) | new |
| `template/event-handler-statements.vue`, `template-pug/event-handler-statements.vue` | statements in `@event` / `v-on:event` (`if`, `const`, `for`), one expression, and the object of `v-on` | new |
| `sfc/entities.vue` | character references outside and inside the template | new |
| `template/doctype.vue`, `template/doctype-public-identifier.vue`, `template/doctype-multi-line.vue`, `sfc/doctype.vue`, `template/script-in-template-type-doctype.vue` | `<!DOCTYPE html>` in the template (first, after an element, in each letter case, with a public identifier and a system literal in quotes, over lines, nested), between the blocks, and in an x-template script | new |
| `template/entities.vue`, `template/entities-legacy-names.vue`, `template/entities-attribute-value.vue` | character references in text and in attribute values: known and misspelt names, numeric forms, the legacy names without `;` (`&amp`, `&noti;`, `&ampx`) and, in a value, a legacy name before `=`, a letter or a digit | new |
| `sfc/root-comment-options.vue` | root comments that set compiler options (`<!-- @strictTemplates true -->`) | new |
| `sfc/lang-unquoted-*.vue` | `lang=ts`, `lang=scss`, `lang=less`, `lang=stylus`, `lang=pug` without quotes select the dialect, one file per block | new |
| `style/single-line-langs.vue`, `style/single-line-attrs.vue`, `style/single-line-attrs-close-next-line.vue`, `style/open-tag-multi-line-langs.vue`, `style/lang-sass-open-tag-multi-line.vue` | the one-line and multi-line open tag for every style `lang`, with attributes, the close tag on the next line | new |
| `style/close-tag-after-code.vue` | `</style>` right after CSS on the last line, multi-line open tag, for every `lang` | new |
| `style/one-line-at-rule.vue` | `.b { @apply p-4; }`, with and without `;`, over two lines, and before `</style>` on its line: the blocks after it are not CSS | new |
| `template/open-tag-multi-line.vue` | `<template` with its attributes on the next line, html, pug and another `lang` | new |
| `template/lang-other.vue`, `lang-other-single-line.vue`, `lang-other-open-tag-multi-line.vue` | a `lang` no grammar is listed for (`ejs`) is drawn as the template | new |
| `template/nested-template-close-multi-line.vue` | a nested `</template` whose `>` is on the next line | new |
| `template/close-tag-slash.vue` | a stray end tag with a `/` before `>` inside the template | new |
| `template/attribute-name-forms.vue`, `template/directive-name-forms.vue` | attribute names that start with a symbol or `[`, and the directive name / argument / modifier splits Vue makes | new |
| `template/slot-name-forms.vue`, `host-html/slot-name-forms.html` | a slot's name holds every character up to the `=`: `v-slot:a.b` and `#a.b` name the slot `a.b`, a slot has no modifiers | new |
| `template/directive-modifier-bracket.vue` | a `[` after the first `.` of a directive name is a modifier's character, not a dynamic argument (`:a.[b.c]` has the modifiers `[b` and `c]`) | new |
| `template/attribute-name-quotes.vue` | a quote is a value's delimiter only right after `=`; anywhere else in a tag it is a character of the name (`@['click']`, `v-bind:a'b`) | new |
| `template/attribute-value-quote-forms.vue`, `attribute-value-multi-line.vue`, `attribute-value-next-line-unindented.vue` | values in single quotes, without quotes, over several lines, on the next line (also at column 0) | new |
| `template/attribute-on-handler.vue` | `onclick` and other `on*` attributes in each quote form and over lines | new |
| `template/style-attribute-multi-line.vue`, `style-attribute-value-next-line.vue`, `style-attribute-value-next-line-unindented.vue`, `style-attribute-unquoted.vue` | a `style` value over lines (the last declaration without `;` closes at the quote), on the next line, without quotes | new |
| `template/script-in-template*.vue`, `template/style-in-template*.vue` | `<script>` / `<style>` inside the template: one line, several lines, a multi-line open tag, `type` / `lang` / `media`, the close tag after code or on the next line | new |
| `template/svg-foreign-object.vue` | HTML inside `<svg><foreignObject>` | new |
| `template-pug/attributes-multi-line.vue`, `attribute-value-next-line.vue`, `attribute-value-single-quoted.vue`, `attribute-value-unquoted.vue`, `directive-name-forms.vue` | the attribute forms of `template/` in pug | new |
| `template-pug/style-attribute-multi-line.vue`, `style-attribute-value-next-line*.vue`, `style-attribute-unquoted.vue` | the `style` value forms in pug | new |
| `template-pug/close-tag-after-code.vue` | `</template>` right after pug on the last line, multi-line open tag | new |
| `template/v-pre.vue`, `template-pug/v-pre.vue` | an element with `v-pre`: its other attributes, its children and their directives, a nested element of the same name, a void element, and the elements after it | new |
| `template/v-pre-open-tag-multi-line.vue`, `host-html/v-pre-open-tag-multi-line.html`, `template-pug/v-pre-attributes-multi-line.vue` | `v-pre` on a later line of the open tag than the tag name: attributes before and after it, a void and a self-closed element, a nested element of the same name; in pug, the attribute list over lines | new |
| `template/v-pre-void-and-self-closed.vue` | `v-pre` on a self-closed and on a void element, void and self-closed elements inside a `v-pre` element, a close tag with a space before `>` | new |
| `host-html/directives.html` | Vue directives (`v-if`, `:prop`, `@event`, `v-for`, `v-model.lazy`, `v-slot`, `#[dyn]`, `.prop`) in a plain `.html` file | new |
| `host-html/interpolation.html` | `{{ }}` in an `.html` file: one line, two per line, several lines, inside a directive's string | new |
| `host-html/v-pre.html` | `{{ }}` and directives under `v-pre`, a nested element of the same name, and an element after it | new |
| `host-html/open-tag-multi-line.html` | directives on their own lines of an open tag, `<template v-slot:…>` on one line | new |
| `host-html/style-attribute.html` | `style` and `:style` in each quote form | new |
| `host-html/template-element.html` | a `<template id>` element in HTML with directives and `{{ }}` | new |
| `host-html/script-and-style.html` | `<script>`, `<script type="text/x-template">` and `<style>` bodies keep their own grammar or draw as Vue HTML | new |
| `host-html/interpolation-in-script-and-style.html` | `{{ }}` in a `<script>` and a `<style>` body is their code, not an interpolation; in an x-template body and in an element it is one | new |
| `host-markdown/fence-vue.md` | a `vue` fenced block: template, `<script setup lang="ts">`, `<style scoped>`; `{{ }}` after the fence is text | new |
| `host-markdown/fence-vue-blocks.md` | a `vue` fence with `<script>`, `<style lang="scss">`, a custom block | new |
| `host-markdown/fence-vue-pug.md` | a `vue` fence with `<template lang="pug">` | new |
| `host-markdown/fence-vue-info-string.md` | `~~~vue`, ```` ```vue{2} ````, a fence inside a list item | new |
| `host-markdown/not-vue.md` | `{{ }}` in inline code, a `js` fence, an indented code block and an HTML comment | new |
| `host-markdown/interpolation-in-embedded-code.md` | `{{ }}` in the front matter, a `<script setup>` and a `<style>` is not an interpolation (a Vue page renders none of them); in a paragraph it is | new |
| `host-markdown/html-directives.md` | Vue directives, `{{ }}`, `<script setup>` and `<style module>` as raw HTML in a markdown page (VitePress) | new |
| `host-markdown/html-inline.md` | the same inline, in a list, a quote, a `<template>` | new |
| `host-markdown/component-tags.md` | which tags are components in markdown, by the rule of `template/component-tag.vue`: in HTML blocks, paragraphs, a heading, a table, lists and quotes; not in the front matter, code, a comment, an attribute, `v-pre` or an autolink, nor a tag that starts an HTML line in a list item or a quote (the markdown grammar gives HTML blocks no scope, so such a line cannot be told from one whose block is not decided yet) | #6170 |
| `host-markdown/fence-vue-nested.md` | a `vue` fence in a `md` fence, in a `v-pre` element and in a quote | new |
| `host-markdown/fence-vue-not-a-fence.md` | a ` ```vue ` line in an HTML comment, a `<script>` and a `ts` fence is text there, as CommonMark has it, not the start of a `vue` fence | new |
| `host-pug/directives.pug` | directives and `{{ }}` in a plain `.pug` file | new |
| `host-pug/interpolation-in-script-and-style.pug` | `{{ }}` in a `script.` and a `style.` body is their code, not an interpolation; on a tag line it is one | new |

Removed: `snippet-import.md` (the single line `<<<`, VitePress snippet import, #3559). The test never ran it: it was
a `.md` file, and the harness opened only `.vue` (`host-markdown/` now draws markdown).

## Measured coverage

Measured on the generated grammars (`vue.tmLanguage.json` and the two injection grammars `vue.directives` /
`vue.interpolations`) with an instrumented tokenizer that records which rule each match comes from. Of the 291 rules
that can match (every `match` / `begin`, without the `(?!)` placeholders the generator writes), the `.vue` fixtures
enter **284**, and 842 of the 843 numbered capture groups of those rules match text (the one left is the `/` of an end
tag of a void element, `</br>`, which is not valid Vue). The 7 other rules are the one-line body of a
block in a language the test has no grammar for (`json5`, `toml`, `graphql`, `stylus`, `postcss`, `sass`), and of a
custom block without `lang` (its language, `text`, is no grammar): VS Code skips a rule whose only pattern is an
`include` it cannot resolve. The fixtures hold those shapes; with stand-in grammars for the six languages their rules
are entered.

### Not in the count

- `mdx-vue` (the fenced `vue` code block in `.mdx`): it injects into `source.mdx`, whose grammar is not fetched, so no
  `.mdx` fixture can be drawn.
- The rule count above is measured on the `.vue` fixtures. `host-html/`, `host-markdown/` and `host-pug/` draw the reach
  of `vue.directives` / `vue.interpolations` and of the fenced `vue` block into those files, outside the count.
- The component tag injections (`vue.markdown*`, `vue.pug*`, made by `scripts/component-tags.ts`) are not counted;
  `host-markdown/component-tags.md`, `template-pug/component-tags.vue` and `host-pug/component-tags.pug` draw them.
- The three hand-written injections for script and style bodies (`vue-sfc-script-leading-operator-fix.json`,
  `vue-sfc-style-at-rule-fix.json`, `vue-sfc-style-variable-injection.json`) are not counted; `script/leading-operator.vue`,
  `style/one-line-at-rule.vue` and `style/v-bind.vue` draw them.
