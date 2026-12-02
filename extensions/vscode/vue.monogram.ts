// Vue Single-File Components — a markup language built on html.ts's pieces. A .vue file is a set of
// top-level blocks (<template>, <script>, <style>, custom): a raw body embedding a sub-language (the
// root's raw-text list, with the block embeds below), but the <template> body is this grammar's own
// markup, html.ts's elements with the template language's attributes and text. The template language's own
// syntax (directives `v-if` / `:bind` / `@event` / `#slot` / `.prop`, and `{{ }}` interpolation) is
// stated here as tokens and rules, once: Monogram draws a tag's attributes from these rules in this
// grammar's own tags, and derives the injection grammars that carry them into the editor's HTML,
// markdown and pug (`manifest.injections`) from the same rules.
// Oracle: vuejs/language-tools' hand-written vue.tmLanguage.json (scopeName text.html.vue).
import {
	adjacent,
	alt,
	altPattern,
	anyChar,
	defineGrammar,
	many,
	noneOf,
	oneOf,
	opt,
	plus,
	range,
	rule,
	seq,
	star,
	token,
} from 'monogram/api';
import {
	elements as htmlElements,
	markup as htmlMarkup,
	markupRules,
	scopes as htmlScopes,
	tokens as H,
} from 'monogram/grammars/html';

const word = oneOf(range('A', 'Z'), range('a', 'z'), range('0', '9'), '_');
const space = oneOf('\t', '\n', '\f', '\r', ' ');
const { Name, VoidName, AttrValue, UnquotedValue, Text, RawText, Comment } = H;

// ── The template language's attribute syntax ──
// A part of an attribute's name: word characters and `-` (`:` and `.` separate the parts of a
// directive's argument and its modifiers, so they end a part).
const AttrPart = token(plus(oneOf(word, '-')));
// A directive's name: `v-` and its name (`v-model`, `v-on`, `v-my-dir`).
const DirName = token(seq('v-', plus(oneOf(word, '-'))));
// Any other attribute name (HTML allows `@`-free names such as `1x`, `$x`, `(e)`, `*ngFor`, `x.y`):
// a first character that starts none of the forms above, then any attribute-name character.
const Generic = token(seq(
	noneOf(
		space,
		'/',
		'>',
		'=',
		'"',
		"'",
		'<',
		'`',
		range('a', 'z'),
		range('A', 'Z'),
		range('0', '9'),
		'_',
		'-',
		':',
		'.',
		'@',
		'#',
		'[',
		'!',
		'?',
	),
	star(noneOf(space, '/', '>', '=', '"', "'", '<', '`')),
));
// A dynamic argument `[expr]` (`:[key]`, `v-slot:[name]`); its inside is an expression.
const DynArg = token(seq('[', star(noneOf(']', '"', "'", '>')), ']'));
// `{{ expr }}`: Vue ends an interpolation at the first `}}` without reading the expression.
const Interpolation = token(seq('{{', star(anyChar(), { greedy: false }), '}}'));

const Value = rule(() => [['=', alt(AttrValue, UnquotedValue)]]);
const Arg = rule(() => [[AttrPart, many(adjacent, ':', adjacent, AttrPart)], [DynArg]]);
const Shorthand = rule(() => [':', '@', '.']);
const DirHead = rule(() => [
	[alt('v-if', 'v-else-if', 'v-else', 'v-for')],
	[DirName, opt(adjacent, ':', opt(adjacent, Arg))],
	[Shorthand, opt(adjacent, Arg)],
	['#', opt(adjacent, Arg)],
]);
// A directive: its head, modifiers (`.trim`, `.once`), a value.
const Directive = rule(() => [[DirHead, many(adjacent, '.', adjacent, AttrPart), opt(Value)]]);
// An attribute: a directive, or a plain attribute (`xlink:href` is one name), or another name.
const Attr = rule(() => [
	Directive,
	[AttrPart, many(adjacent, ':', adjacent, AttrPart), opt(Value)],
	[Generic, opt(Value)],
]);
// html.ts's element rules (void, self-closing, container, raw text) over these attributes, with `{{ }}` a
// node of its own in an element's children.
const { Element, Node, Document } = markupRules({ TagName: Name, Attr, text: [Interpolation] });

// The embedded expression: Monogram's own TS, its expression-only sub-grammar (so `{{ const x }}` does
// not light statement keywords), under the scope the official grammar uses.
const expr = { language: 'source.ts', include: 'source.ts#expression', scope: 'source.ts.embedded.html.vue' };
const injectTo = ['text.html.vue', 'text.html.markdown', 'text.html.derivative', 'text.pug'];

export default defineGrammar({
	name: 'vue',
	scopeName: 'text.html.vue',
	tokens: {
		Name,
		VoidName,
		DirName,
		AttrPart,
		Generic,
		DynArg,
		Interpolation,
		AttrValue,
		UnquotedValue,
		Text,
		RawText,
		Comment,
	},
	rules: { Value, Arg, Shorthand, DirHead, Directive, Attr, Node, Element, Document },
	entry: Document,
	scopes: {
		...htmlScopes,
		'keyword.control.loop.vue': ['v-for'],
		'keyword.control.conditional.vue': ['v-if', 'v-else-if', 'v-else'],
		'punctuation.definition.interpolation.begin.html.vue': ['{{'],
		'punctuation.definition.interpolation.end.html.vue': ['}}'],
		'punctuation.separator.key-value.html.vue': ['[', ']'],
	},
	contextualScopes: [
		{ literal: ':', within: Shorthand, scope: 'punctuation.attribute-shorthand.bind.html.vue' },
		// `.prop` is Vue's shorthand for `v-bind:prop.prop`: a bind shorthand (vuejs/language-tools#3727)
		{ literal: '.', within: Shorthand, scope: 'punctuation.attribute-shorthand.bind.html.vue' },
		{ literal: '@', within: Shorthand, scope: 'punctuation.attribute-shorthand.event.html.vue' },
		{ literal: '#', within: DirHead, scope: 'punctuation.attribute-shorthand.slot.html.vue' },
		{ literal: ':', within: [DirHead, Arg], scope: 'punctuation.separator.key-value.html.vue' },
		{ literal: '.', within: Directive, scope: 'punctuation.separator.key-value.html.vue' },
		{ token: DirName, within: DirHead, scope: 'entity.other.attribute-name.html.vue' },
		{ token: AttrPart, within: [Arg, Directive], scope: 'entity.other.attribute-name.html.vue' },
	],
	// The file is the children of a root region: html.ts's, with the template's attribute names lexed by the rules
	// above (no one attribute-name token) and `{{ }}` a text token. What a .vue file states beyond HTML, each Vue's
	// (@vue/compiler-core 3.5, SFC parse mode):
	// - a tag opened at the top level has a raw body (the root's own raw list, `root.rawText`), ended by `</` + its
	//   name, unless it is a <template> whose `lang` is absent, empty or `html`: that body is MARKUP (this grammar's
	//   elements) and ends at its MATCHING </template> (a nested <template v-if> / <template #slot> inside);
	// - inside the template, <script> <style> bodies are raw text. <textarea> <title> are Vue's RCDATA: raw, but
	//   `{{ }}` still interpolates; a raw-text body here carries no text tokens, so they stay elements (as VS Code's
	//   HTML draws them today) until the region can state a raw body with text tokens;
	// - void and raw-text names are case-sensitive (`<Input>` is a component, `<input>` void);
	// - no optional end tags (the root's list counts the open elements).
	elements: {
		...htmlElements,
		tagTokens: [{ token: 'UnquotedValue', after: '=' }],
		textTokens: [{ token: 'Comment' }, { token: 'Interpolation' }],
		voidTags: { ...htmlElements.voidTags!, ignoreCase: false },
		rawText: [{ tags: ['script', 'style'], token: 'RawText' }],
		root: {
			rawText: [
				{ tags: ['template'], token: 'RawText', unlessAttribute: { name: 'lang', values: [null, '', 'html'] } },
				{ tags: '*', token: 'RawText' },
			],
		},
	},
	embeds: [
		// <template>: without `lang` (or `lang=""` / `lang="html"`) its body is this grammar's own markup (above), drawn by its
		// own patterns under the scope text.html.derivative (the editor's embedded HTML: Emmet and the like work there);
		// `lang="pug"` embeds the editor's pug grammar; another `lang` value is raw text under text.html.derivative.
		{ token: RawText, tag: ['template'], language: 'text.html.derivative', lang: { pug: 'text.pug' } },
		// <script> embeds Monogram's own JS / TS. forceClose: JS can swallow `</script>` mid-line (a `//`
		// comment, a string) and an unterminated `type T =` must unwind at the close (tmbundle#85,
		// #5538/#2060).
		{
			token: RawText,
			tag: ['script'],
			language: 'source.js',
			lang: { ts: 'source.ts', tsx: 'source.tsx', jsx: 'source.js.jsx', coffee: 'source.coffee' },
			forceClose: true,
		},
		// <style>: CSS is well-behaved, so the body keeps a dialect's close line in its dialect (#43).
		{
			token: RawText,
			tag: ['style'],
			language: 'source.css',
			lang: {
				scss: 'source.css.scss',
				less: 'source.css.less',
				stylus: 'source.stylus',
				postcss: 'source.postcss',
				sass: 'source.sass',
			},
		},
		// Custom blocks: any top-level tag with `lang="<x>"` (`<i18n lang="yaml">`, `<docs lang="md">`).
		{
			token: RawText,
			tag: '*',
			lang: {
				md: 'text.html.markdown',
				json: 'source.json',
				jsonc: 'source.json.comments',
				json5: 'source.json5',
				yaml: 'source.yaml',
				toml: 'source.toml',
				gql: 'source.graphql',
				graphql: 'source.graphql',
			},
		},
		// Attribute values: `on*` handlers are JS, `style` is a CSS declaration list (granular, as the
		// hand-written grammar's `vue-directives-style-attr`).
		{ token: AttrValue, when: { sibling: AttrPart, text: seq('on', plus(word)) }, language: 'source.js' },
		{
			token: AttrValue,
			when: { sibling: AttrPart, text: 'style' },
			language: 'source.css',
			include: 'source.css#rule-list-innards',
		},
		// `<script setup generic="T, U extends V">`: a TS type-parameter list, tokenized as the
		// hand-written `vue-directives-generic-attr` does, through source.ts's public repository keys.
		{
			token: AttrValue,
			when: { sibling: AttrPart, text: 'generic' },
			language: 'source.ts',
			valuePatterns: [
				{ include: 'source.ts#comment' },
				{
					name: 'storage.modifier.ts',
					match:
						'(?<![_$[:alnum:]])(?:(?<=\\.\\.\\.)|(?<!\\.))(extends|in|out)(?![_$[:alnum:]])(?:(?=\\.\\.\\.)|(?!\\.))',
				},
				{ include: 'source.ts#type' },
				{ include: 'source.ts#punctuation-comma' },
				{ name: 'keyword.operator.assignment.ts', match: '(=)(?!>)' },
			],
		},
		// A directive's value, a dynamic argument and `{{ }}` are expressions.
		{ token: AttrValue, within: Directive, ...expr },
		{ token: UnquotedValue, within: Directive, ...expr },
		{ token: DynArg, within: Arg, ...expr },
		{ token: Interpolation, ...expr },
	],
	// html.ts's highlight facts without its optional end tags (only the parser read them; Vue has none).
	markup: withoutOptionalEnds(htmlMarkup),
	// VS Code `contributes` packaging → vue.contributes.json, and the injection files: the directives
	// and `{{ }}` are injected onto the editor's HTML / markdown / pug scopes, so a Vue template in any
	// of them lights up (the official topology: vue.directives / vue.interpolations include this
	// grammar's repository keys).
	manifest: {
		extensions: ['.vue'],
		embeddedLanguages: {
			'text.html.derivative': 'html',
			'source.js': 'javascript',
			'source.ts': 'typescript',
			'source.tsx': 'typescriptreact',
			'source.js.jsx': 'javascriptreact',
			'source.css': 'css',
			'source.css.scss': 'scss',
			'source.css.less': 'less',
			'source.stylus': 'stylus',
			'source.postcss': 'postcss',
			'source.ts.embedded.html.vue': 'typescript',
		},
		injections: [
			{
				scopeName: 'vue.interpolations',
				repoKey: 'vue-interpolations',
				contribute: ['Interpolation'],
				injectTo,
				// interpolation lives in text content: the embedded-HTML-fragment scope, markdown, pug
				selector: [
					{ scope: 'text.html.derivative', excludes: ['comment.block'] },
					{ scope: 'text.html.markdown', excludes: ['comment.block'] },
					{ scope: 'text.pug', excludes: ['comment', 'string.comment'] },
				],
			},
			{
				scopeName: 'vue.directives',
				repoKey: 'vue-directives',
				contribute: [{ embed: 'style' }, 'Directive'],
				injectTo,
				// directives live in a tag: the official's per-clause excludes keep them out of an attribute
				// value, JSX and a pug tag name
				selector: [
					{
						scope: 'meta.tag',
						excludes: [
							'meta.attribute',
							'meta.ng-binding',
							'entity.name.tag.pug',
							'attribute_value',
							'source.tsx',
							'source.js.jsx',
						],
					},
					{ scope: 'meta.element', excludes: ['meta.attribute'] },
				],
				// in a pug template the attributes are a `(…)` list separated by `,` (`div(@click="go()", v-else)`)
				host: { attributeDelimiters: ['(', ',', ')'] },
			},
		],
	},
});
function withoutOptionalEnds<T extends { optionalEndTags?: unknown }>({ optionalEndTags: _, ...facts }: T) {
	return facts;
}
