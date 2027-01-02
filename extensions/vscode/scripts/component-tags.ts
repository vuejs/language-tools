// Component tags in a markdown file and in a pug template.
//
// In a template the Vue grammar colors a component tag: `support.class.component.vue` over
// `entity.name.type.class.vue` and `entity.name.tag.html.vue` (vue.monogram.ts, `highlight.tagName`). In a markdown file
// the tags are drawn by VS Code's markdown grammar, and in a pug template by VS Code's pug grammar, which know no
// components. The injection grammars made here give a component tag there the same scopes, by the same rule: a name
// that starts with a letter and is neither a native tag of the Vue compiler nor `slot`.
//
// An injection costs time at every position of a file: its selector is matched against the scope list there, and where
// it holds, its scanner searches the rest of the line. Hence the shapes below: few selectors, each failing early where
// it fails; the ```vue fence rule (markdown-vue.json) carried by the markdown injections, so that one scanner runs per
// position, as before; and the native tag names as a tree, which a scanner rejects faster than a list of 170 names.
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { nativeTags } from '../vue.monogram.ts';

type Rule = { [key: string]: any };
type Grammar = { scopeName: string; injectionSelector: string; patterns: Rule[] };

const componentScopes = 'entity.name.tag.html.vue entity.name.type.class.vue support.class.component.vue';
const schema = 'https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json';

// Where a markdown file has no tags to color: code, comments, embedded languages, the inside of a tag, `v-pre` (whose
// content the template draws as HTML too). An embedded language's own scope is not on the stack where its grammar is
// included without one: markdown marks the regions it embeds with `meta.embedded.*` (the front matter, whose YAML has
// no `source` scope; fenced code; HTML's `<script>` and `<style>`), and a Vue page renders none of them as template.
// The selector stops at the first of these that holds, so the ones that hold most often (a fenced block is also the
// deepest scope list) come first.
const markdownExcluded = [
	'markup.fenced_code',
	'source',
	'meta.tag',
	'comment.block',
	'markup.raw',
	'meta.v-pre.vue',
	'meta.embedded',
];
const notExcluded = markdownExcluded.map(scope => `-${scope}`).join(' ');

/**
 * The selector of markdown-vue.json. Of the places the injections below leave out, the ones where a ```vue fence can
 * start: the markdown of a ````md fence, and a `v-pre` element. (In code, a comment, a tag or an embedded language a
 * fence line is text, as CommonMark has it.)
 */
export const markdownFenceSelector = 'L:meta.embedded.block.markdown, L:meta.v-pre.vue';

// A CommonMark autolink (`<https://vuejs.org>`, `<a@b.c>`) is a link, not a tag, though the template rule would take
// `https:` for a component.
const notAutolink = '(?![a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\\s<>]*>'
	+ "|[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*>)";

// A tag must not be taken where the markdown grammar has yet to decide which block a line starts (a paragraph, an HTML
// block, ...): taken there, the line would be drawn as no block at all. That is the start of a line until the grammar
// enters the block, after which `\G` holds there (the end of the block's begin or while), and in a list item or a quote
// the first position of its content, where `\G` holds before the block and after it alike. Inside a paragraph, which
// has a scope, that position is safe; the HTML block has none, so a component tag that starts an HTML line in a list
// item or a quote is left as the markdown grammar draws it.
const atLineStartOnlyInBlock = '(?:(?<=^<)(?<=\\G<)|(?<!^<))';
const notAtContentStart = '(?:(?<=^<)(?<=\\G<)|(?<!^<)(?<!\\G<))';

function markdownGrammars(vue: Grammar & { repository: Record<string, Rule> }): Grammar[] {
	const tags = Object.values(vue.repository)
		.filter(rule => JSON.stringify(rule.beginCaptures ?? {}).includes('support.class.component.vue'));
	const prefix = '(<)(/?)';
	const natives = `(?:${[...nativeTags, 'slot'].join('|')})`;
	if (tags.length !== 1 || !tags[0]!.begin.startsWith(prefix) || !tags[0]!.begin.includes(natives)) {
		throw new Error(
			'expected one component tag rule beginning with `(<)(/?)` and listing the native tags in the Vue grammar',
		);
	}
	const tag = tags[0]!;
	// The template's rule, its includes pointing into the Vue grammar.
	const tagAt = (position: string): Rule => ({
		...retarget(tag, 'text.html.vue'),
		begin: `(<)${position}${notAutolink}(/?)${tag.begin.slice(prefix.length).replace(natives, nativeTagNames)}`,
	});
	// The two rules never match at the same position, so their order changes no token; this one scans faster.
	const fence = { include: 'markdown.vue.codeblock#vue-code-block' };
	return [
		{
			scopeName: 'vue.markdown',
			injectionSelector: `L:text.html.markdown ${notExcluded} -((markup.list | markup.quote) -meta.paragraph.markdown)`,
			patterns: [tagAt(atLineStartOnlyInBlock), fence],
		},
		{
			// one selector per container: each fails at its first scope outside one
			scopeName: 'vue.markdown.container',
			injectionSelector: ['markup.list', 'markup.quote']
				.map(container => `L:${container} -meta.paragraph.markdown ${notExcluded}`)
				.join(', '),
			patterns: [tagAt(notAtContentStart), fence],
		},
	];
}

// The pug grammar the tests draw with: the one VS Code ships (fetched by scripts/sync-upstream.ts). The injections
// repeat what it does with a tag line, so they are made from its rules, and making them fails when a rule they read or
// include is gone.
const pugGrammarPath = path.resolve(import.meta.dirname, '../tests/embeddedGrammars/pug.tmLanguage.json');

function pugGrammars(): Grammar[] {
	const pug = JSON.parse(readFileSync(pugGrammarPath, 'utf8'));
	const missing = (what: string) => new Error(`the pug grammar (${pugGrammarPath}) has no ${what}`);
	const rule = (key: string): Rule =>
		pug.repository[key] ?? (() => {
			throw missing(`rule "${key}"`);
		})();
	const head = (pattern: Rule): string => {
		const resolved = pattern.include ? rule(pattern.include.slice(1)) : pattern;
		const re = resolved.begin ?? resolved.match;
		if (typeof re !== 'string') {
			throw missing(`begin or match in ${JSON.stringify(pattern)}`);
		}
		return re;
	};
	const before = (patterns: Rule[], include: string) => {
		const index = patterns.findIndex(pattern => pattern.include === include);
		if (index < 0) {
			throw missing(`include of "${include}"`);
		}
		return patterns.slice(0, index);
	};

	// A tag name as the pug grammar takes it (`tag_name`): a component when it starts with a letter and is not a
	// native tag nor `slot` up to its end. (A `.` starts a class in pug: a dotted name is not a tag there.)
	const name = '\\w(?:(?:[\\w:-]+[\\w-])|(?:[\\w-]*))';
	if (!rule('tag_name').begin.includes('(\\w(([\\w:-]+[\\w-])|([\\w-]*)))')) {
		throw missing('tag name of the form `\\w(([\\w:-]+[\\w-])|([\\w-]*))` in "tag_name"');
	}
	const component = `(?=(?!${nativeTagNames}(?![\\w-]|:[\\w:-]*[\\w-]))[a-zA-Z])${name}`;

	// A line is drawn by the first of the pug grammar's root rules that matches, a tag by `complete_tag` within the
	// line rule (`^\s*`), a tag name by `tag_name` within `complete_tag`. The injection takes a component name only
	// where none of the rules tried before those would match: not a keyword (`each`, `if`, `block`, `mixin`, ...), not
	// a dot block (whose rule takes its tag name in its begin: those names keep pug's color).
	const lineRule = pug.patterns.findIndex((pattern: Rule) => pattern.begin === '^\\s*');
	if (lineRule < 0) {
		throw missing('root rule `^\\s*`');
	}
	const completeTag = rule('complete_tag');
	const earlier = [
		...pug.patterns.slice(0, lineRule),
		...before(pug.patterns[lineRule].patterns, '#complete_tag'),
		...before(completeTag.patterns, '#tag_name'),
	];
	const notEarlier = `(?!${earlier.map(pattern => `(?:${uncapture(head(pattern))})`).join('|')})`;

	const pugScopes = `meta.tag.other ${componentScopes}`;
	// Past the name, what `complete_tag` does. It ends before a `: child` for the line rule to start the child there;
	// at the start of a line in a template the line rule has not started, so the child is started here.
	const afterName = completeTag.patterns.map((pattern: Rule) => retarget(pattern, 'text.pug'));
	afterName.splice(
		afterName.findIndex((pattern: Rule) => pattern.include === 'text.pug#printed_expression'),
		0,
		{ include: 'text.pug#complete_tag' },
	);
	for (const key of collectIncludes(afterName)) {
		rule(key.slice('text.pug#'.length));
	}
	return [
		{
			scopeName: 'vue.pug',
			injectionSelector:
				'L:text.pug -source -meta.tag -text.block -comment -string -meta.control.flow -inline.pug -meta.v-pre.vue',
			patterns: [{
				begin: `\\G(?=${component})${notEarlier}(${name})`,
				beginCaptures: { 1: { name: pugScopes } },
				end: '\\.?$',
				patterns: afterName,
			}],
		},
		{
			// `#[Comp]` in text: the inline tag rule tries `tag_name` first.
			scopeName: 'vue.pug.inline',
			injectionSelector: 'L:text.pug tag.inline.pug -source -meta.tag -meta.v-pre.vue',
			patterns: [{
				match: `\\G(${component})`,
				captures: { 1: { name: pugScopes } },
			}],
		},
	];
}

/** The injection grammars, by the path the extension references them at. */
export function generateComponentTagGrammars(vue: any): Record<string, unknown> {
	const artifacts: Record<string, unknown> = {};
	for (const grammar of [...markdownGrammars(vue), ...pugGrammars()]) {
		artifacts[`syntaxes/${grammar.scopeName}.tmLanguage.json`] = { $schema: schema, ...grammar };
	}
	return artifacts;
}

// The native tags and `slot` as a tree of their common starts (`a(?:bbr|ddress|...)?|b(?:...)?|...`): the scanner
// tries a few letters at a `<` where a list makes it try every name.
const nativeTagNames = `(?:${alternation([...nativeTags, 'slot'])})`;

function alternation(words: string[]): string {
	const groups = new Map<string, string[]>();
	for (const word of words) {
		groups.set(word[0]!, [...groups.get(word[0]!) ?? [], word]);
	}
	return [...groups.values()].map(group => {
		let prefix = group[0]!;
		for (const word of group) {
			while (!word.startsWith(prefix)) {
				prefix = prefix.slice(0, -1);
			}
		}
		const tails = group.map(word => word.slice(prefix.length));
		const longer = tails.filter(tail => tail !== '');
		return longer.length ? `${prefix}(?:${alternation(longer)})${tails.includes('') ? '?' : ''}` : prefix;
	}).join('|');
}

// A rule of another grammar, as used from an injection grammar: its local includes (`#x`) name that grammar.
function retarget(rule: Rule, scopeName: string): Rule {
	return JSON.parse(
		JSON.stringify(rule),
		(key, value) => key === 'include' && typeof value === 'string' && value.startsWith('#') ? scopeName + value : value,
	);
}

function collectIncludes(rules: Rule[]): string[] {
	const includes: string[] = [];
	JSON.stringify(rules, (key, value) => {
		if (key === 'include' && value.startsWith('text.pug#')) {
			includes.push(value);
		}
		return value;
	});
	return includes;
}

// A regex with its groups made non-capturing, to sit in a lookaround without moving the numbers of the groups after it.
function uncapture(re: string) {
	let out = '';
	let inClass = false;
	for (let i = 0; i < re.length; i++) {
		const char = re[i]!;
		if (char === '\\') {
			if (/[1-9]/.test(re[i + 1]!)) {
				throw new Error(`a backreference would lose its group: ${re}`);
			}
			out += char + re[++i];
		}
		else if (inClass) {
			inClass = char !== ']';
			out += char;
		}
		else if (char === '[') {
			inClass = true;
			out += char;
		}
		else {
			out += char === '(' && re[i + 1] !== '?' ? '(?:' : char;
		}
	}
	return out;
}
