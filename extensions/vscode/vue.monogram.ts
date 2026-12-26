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
	followedBy,
	many,
	noneOf,
	notFollowedBy,
	oneOf,
	opt,
	optPattern,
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
	scriptEmbed,
	styleValuePatterns,
	tokens as H,
} from 'monogram/grammars/html';

const word = oneOf(range('A', 'Z'), range('a', 'z'), range('0', '9'), '_');
const space = oneOf('\t', '\n', '\f', '\r', ' ');
// The HTML, SVG and MathML tags of `@vue/shared` (case-sensitive), longest first. A test keeps them equal to its lists.
// dprint-ignore
export const nativeTags = [
	'feComponentTransfer', 'feSpecularLighting', 'feDiffuseLighting', 'feDisplacementMap', 'animateTransform',
	'feConvolveMatrix', 'annotation-xml', 'feDistantLight', 'feGaussianBlur', 'linearGradient', 'radialGradient',
	'animateMotion', 'color-profile', 'feColorMatrix', 'foreignObject', 'mmultiscripts', 'feDropShadow', 'feMorphology',
	'fePointLight', 'feTurbulence', 'meshgradient', 'feComposite', 'feMergeNode', 'feSpotLight', 'maligngroup',
	'mprescripts', 'annotation', 'blockquote', 'figcaption', 'malignmark', 'mlabeledtr', 'munderover', 'solidcolor',
	'hatchpath', 'meshpatch', 'mfraction', 'mscarries', 'semantics', 'clipPath', 'colgroup', 'datalist', 'feOffset',
	'fieldset', 'menclose', 'metadata', 'mlongdiv', 'mphantom', 'noscript', 'optgroup', 'polyline', 'progress',
	'template', 'textPath', 'textarea', 'address', 'animate', 'article', 'caption', 'details', 'discard', 'ellipse',
	'feBlend', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feImage', 'feMerge', 'maction', 'meshrow',
	'mfenced', 'mpadded', 'mscarry', 'msgroup', 'msubsup', 'pattern', 'picture', 'polygon', 'section', 'summary',
	'unknown', 'button', 'canvas', 'circle', 'dialog', 'feTile', 'figure', 'filter', 'footer', 'header', 'hgroup',
	'iframe', 'legend', 'marker', 'merror', 'mglyph', 'msline', 'mspace', 'mstack', 'mstyle', 'mtable', 'munder',
	'object', 'option', 'output', 'script', 'select', 'source', 'strong', 'switch', 'symbol', 'aside', 'audio', 'embed',
	'hatch', 'image', 'input', 'label', 'meter', 'mfrac', 'mover', 'mpath', 'mroot', 'msqrt', 'msrow', 'mtext', 'param',
	'small', 'style', 'table', 'tbody', 'tfoot', 'thead', 'title', 'track', 'tspan', 'video', 'abbr', 'area', 'base',
	'body', 'cite', 'code', 'data', 'defs', 'desc', 'form', 'head', 'html', 'line', 'link', 'main', 'mark', 'mask',
	'math', 'menu', 'mesh', 'meta', 'mrow', 'msub', 'msup', 'none', 'path', 'rect', 'ruby', 'samp', 'slot', 'span',
	'stop', 'text', 'time', 'view', 'bdi', 'bdo', 'col', 'del', 'dfn', 'div', 'img', 'ins', 'kbd', 'map', 'mtd', 'mtr',
	'nav', 'pre', 'set', 'sub', 'sup', 'svg', 'use', 'var', 'wbr', 'br', 'dd', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4',
	'h5', 'h6', 'hr', 'li', 'mi', 'mn', 'mo', 'ms', 'ol', 'rp', 'rt', 'td', 'th', 'tr', 'ul', 'a', 'b', 'g', 'i', 'p',
	'q', 's', 'u',
];
const { Name, VoidName, AttrValue, UnquotedValue, Text, RawText, Comment, Doctype } = H;

// ── The template language's attribute syntax (@vue/compiler-core 3.5's tokenizer) ──
// The attribute rules of Monogram's test/fixtures/vuetpl.ts (checked there against @vue/compiler-dom 3.5), in full.
// An attribute's name runs, as in Vue's tokenizer, to a blank, `/`, `>` or `=`, a quote one of its units (Vue begins a
// value at a quote only right after `=`: `@['click']`, `:a'b`, `'a` are names); it is read in pieces that touch
// (`adjacent`): name runs (DirName, AttrPart, Generic), bracket runs (DynArg, BracketName) and the
// punctuation `:` `.` `@` `#`. A name that begins `v-` + a name unit, `:`, `.`, `@` or `#` is a directive: its name,
// then its argument (after the first `:`, or after the shorthand) up to a `.`, then its modifiers, each up to the
// next `.`; any of them may be empty (`@`, `v-on:`, `:a.`), as Vue reads them. In pug's `div(@click, :a="b")`
// (manifest.injections) `(` `,` `)` end every piece (`host.attributeDelimiters`).
// A directive's name: `v-` and any name units up to `:` or `.` (`v-model`, `v-Foo`; declared before AttrPart: it wins
// the tie).
const DirName = token(seq('v-', plus(noneOf(space, '/', '>', '=', '<', ':', '.'))));
// A run of name units that begins with a letter or `_`.
const AttrPart = token(seq(oneOf(range('a', 'z'), range('A', 'Z'), '_'), star(oneOf(word, '-'))));
// A dynamic argument `[expr]` (`:[key]`, `v-slot:[name]`), its inside an expression: ended at the first `]`,
// as Vue's InDirDynamicArg state, which a blank, `/`, `>` or `=` ends with an error.
const DynArg = token(seq('[', star(noneOf(']', space, '/', '>', '=', '<')), ']'));
// A name run that begins with `[` and is no closed `[…]`: a later piece of a plain name or a modifier (`a[b`).
// Outside a dynamic argument's `[…]` a name run stops at `.`: Vue ends an argument and each modifier at every `.`
// (`:$x.y` is argument `$x`, modifier `y`; `:a.[b.c` modifiers `[b`, `c`).
const BracketName = token(seq('[', star(noneOf(space, '/', '>', '=', '<', '.'))));
// A name run that begins with no other piece's unit (`(e)`, `$x`, `*ngIf`, `é`, `!x`, `0`); it stops at `.` and at
// `[`, which in an argument opens a dynamic `[…]` (`:$x[a.b]` is argument `$x[a.b]`).
const Generic = token(seq(
	noneOf(space, '/', '>', '=', '<', range('a', 'z'), range('A', 'Z'), '_', ':', '.', '@', '#', '['),
	star(noneOf(space, '/', '>', '=', '<', '.', '[')),
));
// A modifier: after a `.` inside a name, the text up to the next `.` or the name's end, whatever it holds (Vue's
// InDirModifier state: `:a.[b.c]` has the modifiers `[b` and `c]`). It is read only there (`elements.tagTokens`,
// `inner`): a `.` at a name's start is the prop shorthand, and what follows it an argument.
const Modifier = token(plus(noneOf(space, '/', '>', '=', '<', '.')));
// An inert element's attribute name (html's, with quotes): Vue reads a name in a tag of a `v-pre` element as in any
// tag, so a quote is one of its units (`:['a']`, `@'a'`, `'a` are names, no error).
const AttrName = token(plus(noneOf(space, '/', '>', '=', '<', '\0')), { scope: 'entity.other.attribute-name' });
// `{{ expr }}`: Vue ends an interpolation at the first `}}` without reading the expression.
const Interpolation = token(seq('{{', star(anyChar(), { greedy: false }), '}}'), { scope: 'expression.embedded.vue' });

const Value = rule(() => [['=', alt(AttrValue, UnquotedValue)]]);
// A directive's argument: a run of pieces up to a `.` (`update:show`, `:a` in `::a`, `v-if` in `:v-if`), or a
// closed `[…]` and what touches it up to a `.`, which Vue reads as dynamic (`:[k]x` is one directive). An argument
// that begins otherwise is static, a closed `[…]` inside it included (`:a[b.c]d` is the static argument `a[b.c]d`).
const DynamicArg = rule(() => [[DynArg, many(adjacent, alt(AttrPart, DirName, Generic, DynArg, ':', '@', '#'))]]);
const Arg = rule(() => [
	DynamicArg,
	[
		alt(AttrPart, DirName, Generic, ':', '@', '#'),
		many(adjacent, alt(AttrPart, DirName, Generic, DynArg, ':', '@', '#')),
	],
]);
const Shorthand = rule(() => [':', '.']);
// Vue's slot directive has no modifiers: what follows a `.` of its name is part of its argument (`#item.name` is the
// slot `item.name`), so the head holds it.
const SlotRest = rule(() => [['.', many(adjacent, alt('.', Modifier))]]);
const DirHead = rule(() => [
	['v-slot', opt(adjacent, ':', opt(adjacent, Arg)), opt(adjacent, SlotRest)],
	[DirName, opt(adjacent, ':', opt(adjacent, Arg))],
	[Shorthand, opt(adjacent, Arg)],
	['#', opt(adjacent, Arg), opt(adjacent, SlotRest)],
]);
// Modifiers: a `.` touching the head, then a run of touching pieces in which each `.` begins one, empty when
// another `.` or the name's end follows (`.trim`, `.once`).
const Modifiers = () => opt(adjacent, '.', many(adjacent, alt('.', Modifier)));
// A directive: its head, modifiers, a value.
const Directive = rule(() => [[DirHead, Modifiers(), opt(Value)]], { scope: 'meta.attribute.directive.vue' });
// `v-if` / `v-else-if` / `v-else` / `v-for`: a directive the hand-written grammar scopes as control flow.
const Control = rule(
	() => [[
		alt('v-if', 'v-else-if', 'v-else', 'v-for'),
		opt(adjacent, ':', opt(adjacent, Arg)),
		Modifiers(),
		opt(Value),
	]],
	{
		scope: 'meta.attribute.directive.control.vue',
	},
);
// `@event` / `v-on:event`: the one directive whose value is statements, not an expression (Vue makes it a function's body
// when it holds a `;`). `v-on` without an argument takes an object: it is a `Directive`.
const Listener = rule(
	() => [[
		alt(['@', opt(adjacent, Arg)], ['v-on', adjacent, ':', opt(adjacent, Arg)]),
		Modifiers(),
		opt(Value),
	]],
	{ scope: 'meta.attribute.directive.vue' },
);
// HTML's attribute (one name token, a value; the name with quotes, as Vue's): the only one a tag of an inert element
// holds (`elements.inert`).
const PlainAttr = rule(() => [[AttrName, opt('=', alt(AttrValue, UnquotedValue))]]);
// An attribute: a directive, or a plain attribute's name of touching pieces (`xlink:href`, `[k]`, `a.b`, `(e)`).
const Attr = rule(() => [
	Control,
	Listener,
	Directive,
	[
		AttrPart,
		many(adjacent, alt(AttrPart, DirName, Generic, DynArg, BracketName, Modifier, ':', '.', '@', '#')),
		opt(Value),
	],
	[
		alt(Generic, DynArg),
		many(adjacent, alt(AttrPart, DirName, Generic, DynArg, BracketName, Modifier, ':', '.', '@', '#')),
		opt(Value),
	],
]);
// A top-level block's body (`<script>`, `<style>`, a `<template lang="pug">`, a custom block): one raw token up to
// its close tag (the root's own raw list below). Not html.ts's RawText: that one is the body of a raw-text ELEMENT
// inside the template (`<style>` in the markup), whose language no `lang` selects; a block is what Vue's SFC parser
// reads `lang` on. Two kinds of body, two tokens, each with its own embeds.
const BlockText = token(plus(noneOf('<')), { scope: 'source.embedded' });
// html.ts's element rules (void, self-closing, container, raw text) over these attributes, with `{{ }}` a
// node of its own in an element's children and a raw body of either kind.
const { Element, Node, Document } = markupRules({
	TagName: Name,
	Attr,
	// a DOCTYPE is a node of its own anywhere: Vue's compiler drops one wherever it is, without an error
	text: [Interpolation, Doctype],
	rawText: [RawText, BlockText],
});

// The embedded expression: Monogram's own TS, its expression-only sub-grammar (so `{{ const x }}` does
// not light statement keywords), under the scope the official grammar uses.
const expr = { language: 'source.ts', include: 'source.ts#expression', scope: 'source.ts.embedded.html.vue' };
const statements = { ...expr, include: 'source.ts#statements' };
const injectTo = ['text.html.vue', 'text.html.markdown', 'text.html.derivative', 'text.pug'];
// A pug element line's head: a tag name and `.class` / `#id` shorthands, or the shorthands alone (`div.a#b`, `.a`).
const pugName = plus(oneOf(word, '-'));
const pugHead = altPattern(seq(pugName, star(seq(oneOf('.', '#'), pugName))), plus(seq(oneOf('.', '#'), pugName)));

export default defineGrammar({
	name: 'vue',
	displayName: 'Vue',
	scopeName: 'text.html.vue',
	tokens: {
		Name,
		VoidName,
		DirName,
		AttrPart,
		DynArg,
		BracketName,
		Generic,
		Modifier,
		Interpolation,
		AttrName,
		AttrValue,
		UnquotedValue,
		Text,
		RawText,
		BlockText,
		Comment,
		Doctype,
	},
	rules: {
		Value,
		DynamicArg,
		Arg,
		Shorthand,
		SlotRest,
		DirHead,
		Directive,
		Control,
		Listener,
		Attr,
		PlainAttr,
		Node,
		Element,
		Document,
	},
	entry: Document,
	// The scopes are declared without the language suffix: the generator appends `markup.language` (`html.vue`). A
	// name that already ends in a language segment (`keyword.control.loop.vue`) is written complete and kept as written.
	scopes: {
		...htmlScopes,
		'keyword.control.loop.vue': ['v-for'],
		'keyword.control.conditional.vue': ['v-if', 'v-else-if', 'v-else'],
		'punctuation.definition.interpolation.begin': ['{{'],
		'punctuation.definition.interpolation.end': ['}}'],
		'punctuation.separator.key-value': ['[', ']'],
	},
	contextualScopes: [
		{ literal: ':', within: Shorthand, scope: 'punctuation.attribute-shorthand.bind' },
		// `.prop` is Vue's shorthand for `v-bind:prop.prop`: a bind shorthand (vuejs/language-tools#3727)
		{ literal: '.', within: Shorthand, scope: 'punctuation.attribute-shorthand.bind' },
		{ literal: '@', within: Listener, scope: 'punctuation.attribute-shorthand.event' },
		{ literal: '#', within: DirHead, scope: 'punctuation.attribute-shorthand.slot' },
		{ literal: ':', within: [DirHead, Control, Listener], scope: 'punctuation.separator.key-value' },
		// a `:` inside an argument (`update:show`) and a modifier's `.` keep the scope the hand-written grammar gave them
		{ literal: ':', within: [Arg, DynamicArg], scope: 'punctuation.attribute-shorthand.bind' },
		{ literal: '.', within: [Directive, Control, Listener], scope: 'punctuation.attribute-shorthand.bind' },
		{ token: DirName, within: [DirHead, Arg, DynamicArg], scope: 'entity.other.attribute-name' },
		{ token: AttrPart, within: [Arg, DynamicArg], scope: 'entity.other.attribute-name' },
		{ token: Modifier, within: [Directive, Control, Listener], scope: 'entity.other.attribute-name' },
		{ literal: 'v-slot', within: DirHead, scope: 'entity.other.attribute-name' },
		{ literal: 'v-on', within: Listener, scope: 'entity.other.attribute-name' },
		{ literal: '.', within: SlotRest, scope: 'entity.other.attribute-name' },
		// a comment between the blocks is Vue's (one in the template is HTML's)
		{ token: Comment, within: Document, scope: 'comment.block.vue' },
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
		// a value, quoted or not, only right after `=` (Vue's stateBeforeAttrValue): elsewhere in a tag a quote is a name's unit
		tagTokens: [{ token: 'AttrValue', after: '=' }, { token: 'UnquotedValue', after: '=' }, {
			token: 'Modifier',
			after: '.',
			inner: true,
		}],
		textTokens: [{ token: 'Comment' }, { token: 'Doctype' }, { token: 'Interpolation' }],
		voidTags: { ...htmlElements.voidTags!, ignoreCase: false },
		rawText: [{ tags: ['script', 'style'], token: 'RawText' }],
		// `v-pre` (a directive named `pre`: `v-pre`, `v-pre.x`, `v-pre:x`, with or without a value): Vue compiles neither the
		// element nor its subtree. Every attribute of its tags is HTML's (`:a="b"` an attribute named `:a`), `{{ }}` is text;
		// comments, a DOCTYPE and character references are read as anywhere.
		inert: {
			attributeName: seq('v-pre', optPattern(oneOf(':', '.'), star(noneOf(space, '/', '>', '=')))),
			attributeRule: 'PlainAttr',
			textTokens: [{ token: 'Comment' }, { token: 'Doctype' }],
			highlight: { scope: 'meta.v-pre.vue' },
		},
		// In the template, a tag is HTML's (`entity.name.tag.html`) but a <template> and a component, which are Vue's:
		// `entity.name.tag.template.html.vue`, and `support.class.component.vue` over `entity.name.type.class.vue` and
		// `entity.name.tag.html.vue`. A component is a tag that compiler-dom gives `tagType: COMPONENT` with its default
		// parser options: its name starts with a letter and is neither a native tag (`nativeTags`) nor `slot`.
		highlight: {
			tagName: [
				{ match: seq('template', notFollowedBy(noneOf(space, '/', '>'))), scope: 'entity.name.tag', withName: true },
				{
					match: seq(
						notFollowedBy(seq(altPattern(...nativeTags, 'slot'), notFollowedBy(noneOf(space, '/', '>')))),
						oneOf(range('a', 'z'), range('A', 'Z')),
					),
					scope: 'entity.name.tag.html.vue entity.name.type.class.vue support.class.component.vue',
				},
			],
		},
		root: {
			rawText: [
				{ tags: ['template'], token: 'BlockText', unlessAttribute: { name: 'lang', values: [null, '', 'html'] } },
				{ tags: '*', token: 'BlockText' },
			],
			// a block's name scope holds its name: `entity.name.tag.script.html.vue`
			highlight: { tagName: [{ scope: 'entity.name.tag', withName: true }] },
		},
	},
	embeds: [
		// <template>: without `lang` (or `lang=""` / `lang="html"`) its body is this grammar's own markup (above), drawn by its
		// own patterns under the scope text.html.derivative (the editor's embedded HTML: Emmet and the like work there);
		// `lang="pug"` embeds the editor's pug grammar; another `lang` value (`ejs`, …) is read raw, as Vue reads it, and drawn
		// as the template it is preprocessed into (Vue compiles the output of the lang's preprocessor as the template).
		{ token: BlockText, tag: ['template'], language: 'text.html.derivative' },
		// pug can swallow `</template>` mid-line (a line of HTML in pug reads it as a tag): its body ends at the first line
		// holding the close, as a <script> body does.
		{ token: BlockText, tag: ['template'], lang: { pug: 'text.pug' }, forceClose: true },
		// <script> embeds Monogram's own JS / TS. forceClose: JS can swallow `</script>` mid-line (a `//`
		// comment, a string) and an unterminated `type T =` must unwind at the close (tmbundle#85,
		// #5538/#2060).
		{
			token: BlockText,
			tag: ['script'],
			language: 'source.js',
			lang: { ts: 'source.ts', tsx: 'source.tsx', jsx: 'source.js.jsx', coffee: 'source.coffee' },
			forceClose: true,
		},
		// <style>: CSS is well-behaved, so the body keeps a dialect's close line in its dialect (#43). (An at-rule that ends
		// with `;` is not: syntaxes/vue-sfc-style-at-rule-fix.json.)
		{
			token: BlockText,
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
		// Custom blocks: any other top-level tag (`<i18n lang="yaml">`, `<docs lang="md">`); one whose `lang` lists no
		// value below is plain text.
		{
			token: BlockText,
			tag: '*',
			language: 'text',
			lang: {
				html: 'text.html.derivative',
				vue: 'text.html.vue',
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
		// ... in a language a <script>, a <style> or a <template> takes: as there, and always ended at the close tag.
		{
			token: BlockText,
			tag: '*',
			lang: {
				js: 'source.js',
				ts: 'source.ts',
				tsx: 'source.tsx',
				jsx: 'source.js.jsx',
				coffee: 'source.coffee',
				css: 'source.css',
				scss: 'source.css.scss',
				less: 'source.css.less',
				stylus: 'source.stylus',
				postcss: 'source.postcss',
				sass: 'source.sass',
				pug: 'text.pug',
			},
			forceClose: true,
		},
		// Inside the template, <script> / <style> are HTML's raw-text elements, whatever their `lang` (Vue reads `lang` on a
		// top-level block only): a <script> is HTML's (by its `type`: JS, the template's own markup for a client-side
		// template type such as `text/x-template`, otherwise a data block in no language), a <style> CSS.
		scriptEmbed,
		{ token: RawText, tag: ['style'], language: 'source.css' },
		// Attribute values: `on*` handlers are JS in a string, as VS Code's HTML draws them; `style` is a CSS declaration
		// list (granular, as the hand-written grammar's `vue-directives-style-attr`), its CSS under the name that grammar
		// gives it.
		{ token: AttrValue, when: { sibling: AttrPart, text: seq('on', plus(word)) }, language: 'source.js', string: true },
		{
			token: AttrValue,
			when: { sibling: AttrPart, text: 'style' },
			language: 'source.css.embedded.html.vue',
			valueScope: 'source.css.embedded.html.vue',
			valuePatterns: styleValuePatterns,
			scope: 'meta.attribute.style.vue',
		},
		// `<script setup generic="T, U extends V">`: a TS type-parameter list, tokenized as the
		// hand-written `vue-directives-generic-attr` does, through source.ts's public repository keys.
		{
			token: AttrValue,
			when: { sibling: AttrPart, text: 'generic' },
			language: 'source.ts',
			scope: 'meta.attribute.generic.vue',
			valueScope: 'meta.type.parameters.vue',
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
		// A listener's value is statements; every other directive's, a dynamic argument and `{{ }}` are expressions.
		// Statements half typed over several lines (`const a =`) leave a region open, which `forceClose` ends at the quote.
		{ token: AttrValue, within: Listener, ...statements, forceClose: true },
		{ token: UnquotedValue, within: Listener, ...statements },
		{ token: AttrValue, within: Directive, ...expr },
		{ token: UnquotedValue, within: Directive, ...expr },
		{ token: AttrValue, within: Control, ...expr },
		{ token: UnquotedValue, within: Control, ...expr },
		{ token: DynArg, within: DynamicArg, ...expr },
		{ token: Interpolation, ...expr },
		// A root comment `<!-- @strictTemplates true -->` is a compiler option to language-tools (vueCompilerOptions.ts reads
		// `@`, a name and a JSON value from a root comment's text); to Vue it is a comment, so the parser reads a comment.
		{
			token: Comment,
			within: Document,
			language: 'source.json',
			include: 'source.json#value',
			head: [
				{ pattern: star(space) },
				{ pattern: '@', scope: 'punctuation.definition.block.tag.comment.vue' },
				{ pattern: plus(oneOf(word, '$')), scope: 'storage.type.class.comment.vue' },
				{ pattern: followedBy(space) },
			],
		},
	],
	// html.ts's highlight facts without its optional end tags (only the parser read them; Vue has none).
	// Its own scopes end `.html.vue`, as the hand-written grammar's.
	markup: { ...withoutOptionalEnds(htmlMarkup), language: 'html.vue' },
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
				contribute: [{ inert: true }, 'Interpolation'],
				injectTo,
				// interpolation lives in text content: the embedded-HTML-fragment scope, markdown, pug. Not in the code
				// of another language, which each host marks in its own way (an included grammar's own scope is not
				// on the stack): HTML the body of a `<script>` / `<style>` (`source.*`; an x-template body is
				// `text.html.basic`, Vue); markdown its front matter, fenced code and HTML `<script>` / `<style>`
				// (`meta.embedded.*`, a Vue page renders none of them as template); pug a `script.` / `style.` body
				// (`meta.raw-text.pug.vue`, vue-pug-raw-text.json)
				selector: [
					{ scope: 'text.html.derivative', excludes: ['comment.block', 'source'] },
					// not in markdown's code: a fenced block of another language, an indented block
					{
						scope: 'text.html.markdown',
						excludes: ['comment.block', 'markup.fenced_code', 'markup.raw', 'meta.embedded'],
					},
					{ scope: 'text.pug', excludes: ['comment', 'string.comment', 'meta.raw-text.pug.vue'] },
				],
			},
			{
				scopeName: 'vue.directives',
				repoKey: 'vue-directives',
				contribute: [{ embed: 'style' }, 'Control', 'Listener', 'Directive'],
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
							// the code of a pug `script.` / `style.` block (vue-pug-raw-text.json), which pug scopes like a tag
							'meta.raw-text.pug.vue',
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
			// a `v-pre` on a later line of an HTML start tag (`<div⏎  v-pre⏎>`): the rest of the tag and the element are plain.
			// Not in a void or raw-text element's tag (VS Code's HTML scopes), nor in pug (`div(⏎  v-pre⏎)`: see below).
			{
				scopeName: 'vue.v-pre.html',
				repoKey: 'vue-v-pre-html',
				contribute: [{ inert: 'start-tag' }],
				injectTo,
				selector: [
					{
						scope: 'meta.tag',
						excludes: [
							'meta.attribute',
							'attribute_value',
							'text.pug',
							'meta.tag.metadata.script',
							'meta.tag.metadata.style',
							...['base', 'link', 'meta'].map(n => `meta.tag.metadata.${n}.void`),
							...['col', 'hr', 'input'].map(n => `meta.tag.structure.${n}.void`),
							...['area', 'br', 'wbr'].map(n => `meta.tag.inline.${n}.void`),
							...['embed', 'img', 'param', 'source', 'track'].map(n => `meta.tag.object.${n}.void`),
						],
					},
				],
			},
			// a `v-pre` element in pug (`div(v-pre)`): its line and the lines indented under it are plain pug
			{
				scopeName: 'vue.v-pre.pug',
				repoKey: 'vue-v-pre-pug',
				contribute: [{ inert: true }],
				injectTo,
				selector: [{ scope: 'text.pug', excludes: ['comment', 'string.comment', 'meta.raw-text.pug.vue'] }],
				host: { attributeDelimiters: ['(', ',', ')'], indentedElements: { head: pugHead } },
			},
		],
	},
});
function withoutOptionalEnds<T extends { optionalEndTags?: unknown }>({ optionalEndTags: _, ...facts }: T) {
	return facts;
}
