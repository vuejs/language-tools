import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import grammar from '../vue.monogram.ts';
import { scopeLookup, type TextTok, tokenize } from './vueGrammarHarness.ts';
import { cases } from './vueIssueCases.ts';

// Vue highlighting correctness gates, ported from monogram (vue-directives / vue-embed-boundary /
// vue-interp-expr / vue-raw-style-embed-sites / vue-issue-cases). They assert tokenization
// PROPERTIES of the generated grammar — stronger than the snapshot fixtures — and embed the real
// VS Code TS/JS/CSS grammars (this repo's embeddedGrammars), so the asserted scopes are what an
// editor actually produces.
const find = (toks: TextTok[], text: string, pred: (scopes: string) => boolean = () => true) =>
	toks.find(t => t.text === text && pred(t.scopes));

describe('vue directives + interpolation', async () => {
	const sfc = [
		'<template>',
		'  <ul id="main">',
		'    <li v-for="item in items" :key="item.id" @click="go(item)">',
		'      {{ item.name + 1 }}',
		'    </li>',
		'    <p v-if="show">x</p>',
		'  </ul>',
		'</template>',
	].join('\n');
	const toks = await tokenize(sfc);

	it('v-for → keyword.control.loop.vue', () =>
		assert.ok(find(toks, 'v-for', s => s.includes('keyword.control.loop.vue'))));
	it('v-if → keyword.control.conditional.vue', () =>
		assert.ok(find(toks, 'v-if', s => s.includes('keyword.control.conditional.vue'))));
	it(': v-bind shorthand → punctuation.attribute-shorthand.bind', () =>
		assert.ok(find(toks, ':', s => s.includes('punctuation.attribute-shorthand.bind'))));
	it('@ v-on shorthand → punctuation.attribute-shorthand.event', () =>
		assert.ok(find(toks, '@', s => s.includes('punctuation.attribute-shorthand.event'))));

	it('v-for value `item` → embedded TS variable', () =>
		assert.ok(find(toks, 'item', s => s.includes('source.ts') && s.includes('variable'))));
	it('v-for value `in` → embedded TS keyword', () =>
		assert.ok(find(toks, 'in', s => s.includes('source.ts') && s.includes('keyword'))));
	it('@click value `go` → embedded TS', () => assert.ok(find(toks, 'go', s => s.includes('source.ts'))));

	it('{{ → interpolation.begin', () =>
		assert.ok(find(toks, '{{', s => s.includes('punctuation.definition.interpolation.begin'))));
	it('}} → interpolation.end', () =>
		assert.ok(find(toks, '}}', s => s.includes('punctuation.definition.interpolation.end'))));
	it('interpolation body `1` → embedded TS numeric', () =>
		assert.ok(find(toks, '1', s => s.includes('source.ts') && s.includes('constant.numeric'))));

	it('plain attr value `main` stays HTML, not TS', () =>
		assert.ok(find(toks, 'main', s => s.includes('string') && !s.includes('source.ts'))));
});

// An embedded grammar (the editor's TS/JS) must not consume past the host's structural boundary,
// even when its own region is open mid-construct.
describe('vue embed boundary', () => {
	it('#1666: trailing `type Foo = 123` then </script> — embed ends, template is not swallowed', async () => {
		const t = await tokenize('<script lang="ts">\ntype Foo = 123\n</script>\n<template><b /></template>');
		assert.ok(find(t, 'type', s => s.includes('source.ts') && s.includes('storage.type')));
		assert.strictEqual(t.some(tk => tk.text === 'template' && tk.scopes.includes('source.ts')), false);
		assert.strictEqual(t.some(tk => tk.text === 'b' && tk.scopes.includes('source.ts')), false);
	});

	it('#5012: `:value="msg as string"` — the as-cast is bounded by the quote', async () => {
		const t = await tokenize(
			'<template>\n  <b :value="msg as string">ok</b>\n</template>\n<script>const z = 1</script>',
		);
		assert.ok(find(t, 'as', s => s.includes('source.ts')));
		assert.strictEqual(t.some(tk => tk.text === 'ok' && tk.scopes.includes('source.ts')), false);
		assert.ok(find(t, 'b', s => s.includes('entity.name.tag') && !s.includes('source.ts')));
		assert.ok(find(t, 'const', s => s.includes('source.js') && s.includes('storage.type')));
	});

	it('a one-line rule with an at-rule (`.b { @apply p-4; }`) — the next blocks are not CSS', async () => {
		const t = await tokenize(
			'<style>\n.b { @apply p-4; }\n</style>\n<script setup lang="ts">\nconst a = 1\n</script>\n<style\n  scoped\n>\n.c { @apply p-4; }\n</style>\n<docs>\nlast\n</docs>',
		);
		assert.ok(find(t, 'p-4', s => s.includes('source.css')) ?? find(t, 'apply', s => s.includes('source.css')));
		assert.ok(find(t, 'const', s => s.includes('source.ts') && s.includes('storage.type')));
		assert.strictEqual(
			t.some(tk => ['script', 'docs', 'last'].includes(tk.text) && tk.scopes.includes('source.css')),
			false,
		);
	});

	it('an at-rule before `</style>` on the same line — the rule keeps its colours and the next block is not CSS', async () => {
		for (
			const body of [
				'.b { @apply p-4 }',
				'.b {\n  @apply p-4; }',
				'.b {\n  @apply p-4\n    m-4; }',
				'.b {\n  color: red; }',
			]
		) {
			const t = await tokenize(`<style>\n${body}</style>\n<docs>\nlast\n</docs>`);
			assert.ok(
				find(t, '}', s => s.includes('source.css') && s.includes('punctuation.section.property-list.end')),
				body,
			);
			assert.strictEqual(
				t.some(tk => ['docs', 'last'].includes(tk.text) && tk.scopes.includes('source.css')),
				false,
				body,
			);
		}
	});

	it('#3999: multi-line `<script lang="ts">` start tag — body still embeds as TS', async () => {
		const t = await tokenize('<script\n  lang="ts"\n>\nconst mlx = 1\n</script>');
		assert.ok(find(t, 'const', s => s.includes('source.ts') && s.includes('storage.type')));
		const t2 = await tokenize('<script\n  setup\n>\nvar mly = 1\n</script>');
		assert.ok(find(t2, 'var', s => s.includes('source.js')));
	});
});

// `{{ }}` / directive values embed an EXPRESSION (source.ts#expression), not a whole program: a
// statement keyword at the top must not highlight, an expression operator must, and a statement in
// a nested block must (it re-enters $self).
describe('vue interpolation expression scoping', () => {
	const wrap = (expr: string) => `<template>\n  <p>{{ ${expr} }}</p>\n</template>`;
	const tok = (toks: TextTok[], text: string) => toks.find(t => t.text === text);

	it('`{{ const foo }}`: const reaches the embed but is NOT storage.type', async () => {
		const k = tok(await tokenize(wrap('const foo = 1')), 'const');
		assert.strictEqual(k?.scopes.includes('source.ts'), true);
		assert.strictEqual(k?.scopes.includes('storage.type'), false);
	});
	it('`{{ return x }}`: return is NOT keyword.control', async () => {
		const k = tok(await tokenize(wrap('return x')), 'return');
		assert.ok(k && !k.scopes.includes('keyword.control'));
	});
	it('`{{ for }}`: for is NOT keyword.control', async () => {
		const k = tok(await tokenize(wrap('for (;;) {}')), 'for');
		assert.ok(k && !k.scopes.includes('keyword.control'));
	});
	it('`{{ typeof x }}`: typeof IS keyword.operator', async () => {
		const k = tok(await tokenize(wrap('typeof x')), 'typeof');
		assert.strictEqual(k?.scopes.includes('keyword.operator'), true);
	});
	// `as` is an expression operator that must stay highlighted (not suppressed like a statement
	// keyword). VS Code's TS grammar scopes the cast `as` as keyword.control.as.ts, so assert the
	// keyword family rather than monogram's keyword.operator.
	it('`{{ x as Foo }}`: as stays a keyword (highlighted)', async () => {
		const k = tok(await tokenize(wrap('x as Foo')), 'as');
		assert.strictEqual(k?.scopes.includes('keyword'), true);
	});
	it('`{{ new Date() }}`: new IS scoped', async () => {
		const k = tok(await tokenize(wrap('new Date()')), 'new');
		assert.ok(k && (k.scopes.includes('keyword.operator') || k.scopes.includes('new')));
	});
	it('#5722: ternary `:` in {{ }} is NOT a v-bind shorthand and highlighting recovers', async () => {
		const t = await tokenize(wrap("ok ? 'a' : 'b'"));
		const colon = tok(t, ':');
		assert.ok(colon && !colon.scopes.includes('attribute-shorthand'));
		const closeTags = t.filter(tk => tk.text === 'template');
		assert.strictEqual(closeTags.length > 0 && closeTags.every(tk => !tk.scopes.includes('source.ts')), true);
	});
	it('nested `{{ (()=>{const x})() }}`: const IS storage.type (re-enters $self)', async () => {
		const k = tok(await tokenize(wrap('(() => { const x = 1 })()')), 'const');
		assert.strictEqual(k?.scopes.includes('storage.type'), true);
	});
});

// A listener's value (`@click`, `v-on:click`) holds statements: Vue wraps it in a function's body when it has a `;`.
// Every other directive's value is an expression, the object of an argument-less `v-on` too.
describe('vue event handler statements', () => {
	const value = (attr: string, lang = '') =>
		tokenize(
			lang
				? `<template lang="pug">\ndiv(${attr})\n</template>`
				: `<template>\n  <b ${attr} id="after">x</b>\n</template>`,
		);
	const isKeyword = (toks: TextTok[], text: string) =>
		toks.find(t => t.text === text)?.scopes.split(' ').some(s => /^(keyword\.control|storage\.type)/.test(s)) ?? false;

	for (const head of ['@click', 'v-on:click', '@click.stop', '@update:show', '@[name]']) {
		it(`${head}="if (x) { go(); }": if is a keyword`, async () => {
			const t = await value(`${head}="if (x) { go(); }"`);
			assert.ok(isKeyword(t, 'if'));
			assert.ok(find(t, 'go', s => s.includes('entity.name.function')));
			assert.ok(find(t, 'after', s => s.includes('string.quoted') && !s.includes('source.ts')));
		});
	}
	it('`const` / `for` / `return` in a handler are keywords', async () => {
		const t = await value('@click="const a = 1; for (const b of c) go(b); return a"');
		for (const word of ['const', 'for', 'return']) {
			assert.ok(isKeyword(t, word), word);
		}
	});
	it('in pug too', async () => assert.ok(isKeyword(await value('@click="if (x) { go(); }"', 'pug'), 'if')));
	it('a handler over several lines, finished or not, ends at its closing quote', async () => {
		for (const body of ['if (x) {\n    go();\n  }', 'const a =', 'let b:', 'if (', 'a = {']) {
			const t = await value(`@click="\n  ${body}\n"`);
			assert.ok(find(t, 'after', s => s.includes('string.quoted') && !s.includes('source.ts')), body);
		}
	});
	it('`v-on="{ if: a }"` and `:a="if (x) b"` stay expressions', async () => {
		assert.strictEqual(isKeyword(await value('v-on="{ if: a }"'), 'if'), false);
		assert.strictEqual(isKeyword(await value(':a="if (x) b"'), 'if'), false);
	});
});

// A `<style lang="X">` body must embed the CSS dialect the grammar declares, at every structural
// position. Oracle = the grammar's own embed map (closed loop, no hand-written grammar needed).
describe('vue raw-style embed', () => {
	const styles = (grammar.embeds as { tag?: string | string[]; language?: string; lang?: Record<string, string> }[])
		.filter(e => Array.isArray(e.tag) && e.tag.includes('style'));
	const dialects: [string | null, string][] = [
		[null, styles.find(e => e.language && !e.lang)!.language!],
		...styles.flatMap(e => Object.entries(e.lang ?? {})),
	];
	const witnesses = (lang: string | null) => {
		const open = lang === null ? '<style>' : `<style lang="${lang}">`;
		return [
			{ pos: 'content-line', src: `${open}\n.midline { a: 1 }\n</style>`, find: 'midline' },
			{ pos: 'close-line', src: `${open}\n.firstline { a: 1 }\n.closeline { b: 2 }</style>`, find: 'closeline' },
			{ pos: 'single-line', src: `${open}.oneline { c: 3 }</style>`, find: 'oneline' },
		];
	};

	for (const [lang, expected] of dialects) {
		for (const w of witnesses(lang)) {
			it(`<style ${lang === null ? '(default)' : `lang="${lang}"`}> @ ${w.pos} → ${expected}`, async () => {
				const toks = await tokenize(w.src);
				const t = toks.find(x => x.text.includes(w.find));
				assert.ok(t?.scopes.split(' ').includes(expected));
			});
		}
	}
});

// A custom block in a language a `<script>` or a `<style>` takes is drawn as there, and ends at its own close tag
// whatever its language leaves open.
describe('vue custom block languages', () => {
	const langs: Record<string, [body: string, text: string, scope: string]> = {
		ts: ['export default { a: 1 }', 'export', 'source.ts'],
		tsx: ['export default <b />', 'export', 'source.tsx'],
		js: ['export default { a: 1 }', 'export', 'source.js'],
		jsx: ['export default <b />', 'export', 'source.js.jsx'],
		coffee: ['a = 1', '1', 'source.coffee'],
		css: ['.b { @apply p-4; }', 'b', 'source.css'],
		scss: ['.b { top: 0; }', 'b', 'source.css.scss'],
		less: ['b { top: 0; }', 'top', 'source.css.less'],
		pug: ['p hello', 'p', 'text.pug'],
	};
	for (const [lang, [body, text, scope]] of Object.entries(langs)) {
		it(`<config lang="${lang}">`, async () => {
			for (const open of [`<config lang="${lang}">`, `<config\n  lang="${lang}"\n>`]) {
				const t = await tokenize(`${open}\n${body}\n</config>\n<script>\nconst z = 1\n</script>`);
				assert.ok(t.some(tk => tk.text.includes(text) && tk.scopes.split(' ').includes(scope)), open);
				assert.ok(
					find(
						t,
						'const',
						s => s.startsWith('text.html.vue') && s.includes('source.js ') && s.includes('storage.type'),
					),
					open,
				);
			}
		});
	}
	it('`type A =` before the close tag of a `lang="ts"` block does not reach the next block', async () => {
		const t = await tokenize('<config lang="ts">\ntype A =\n</config>\n<script>\nconst z = 1\n</script>');
		assert.ok(find(t, 'const', s => s.includes('source.js') && !s.includes('source.ts')));
	});
});

// Real reported issues against the Vue grammar — a regression corpus. Each check looks up the
// scope at the middle of `at`'s nth occurrence (mirroring monogram's bench).
describe('vue issue regressions', () => {
	for (const c of cases) {
		it(`${c.id} ${c.title}`, async () => {
			const look = await scopeLookup(c.src);
			const at = (text: string, nth = 0) => {
				let i = -1;
				for (let k = 0; k <= nth; k++) i = c.src.indexOf(text, i + 1);
				return i < 0 ? '__NOT_FOUND__' : look(i + Math.floor(text.length / 2)).join(' ');
			};
			for (const ch of c.checks) {
				assert.strictEqual(ch.want(at(ch.at, ch.nth)), true, `${c.id}: ${ch.desc} (at ${JSON.stringify(ch.at)})`);
			}
		});
	}
});
