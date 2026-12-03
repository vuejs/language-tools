// Tokenizes a .vue source string through the GENERATED Vue grammar + its injections, the same
// way VS Code does — with grammarSvg.ts's tokenizer, which resolves the grammar/injection set from
// the extension's `package.json` `contributes` and the embedded grammars scripts/upstream.json
// lists as fetched (the same set grammar.spec.ts draws with). Ported from monogram's
// vue-grammar-harness.ts: the Vue correctness gates that lived in monogram assert tokenization
// PROPERTIES (not snapshots), so they move here with this `tokenize(src)` helper.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { createGrammarSvg } from './grammarSvg.ts';

const packageJsonPath = path.resolve(import.meta.dirname, '../package.json');
const root = path.resolve(import.meta.dirname, '../../..');
const upstream: { fetched: { file: string }[] } = JSON.parse(
	readFileSync(path.resolve(root, 'scripts/upstream.json'), 'utf8'),
);

// CSS dialects the Vue grammar can embed but for which we ship no grammar (only css + scss are
// real). A one-scope stub keeps the dialect scope resolvable, so a `<style lang="less">` body
// still carries source.css.less — mirroring monogram's harness — without a full dialect grammar.
const stubsDir = mkdtempSync(path.join(tmpdir(), 'vue-css-stubs-'));
const stub = (scopeName: string) => {
	const file = path.join(stubsDir, `${scopeName}.json`);
	writeFileSync(file, JSON.stringify({ scopeName, patterns: [{ match: '[^\\n]+', name: scopeName }] }));
	return file;
};

const grammarSvgPromise = createGrammarSvg(packageJsonPath, {
	themes: ['dark_modern'],
	themesDir: path.resolve(import.meta.dirname, './themes'),
	extraGrammarPaths: [
		...upstream.fetched
			.filter(({ file }) => file.endsWith('.tmLanguage.json'))
			.map(({ file }) => path.resolve(root, file)),
		...['source.css.less', 'source.sass', 'source.stylus', 'source.postcss'].map(stub),
	],
});

interface Tok {
	startIndex: number;
	endIndex: number;
	scopes: string[];
}

const work = mkdtempSync(path.join(tmpdir(), 'vue-harness-'));
let counter = 0;

// Per-line token arrays for a source.
async function tokenizeLines(src: string): Promise<Tok[][]> {
	const { tokenize } = await grammarSvgPromise;
	const fixture = path.join(work, `case-${counter++}.vue`);
	writeFileSync(fixture, src);
	const { lines, tokens } = await tokenize(fixture);
	const out: Tok[][] = lines.map(() => []);
	for (const { line, start, end, scopes } of tokens) {
		out[line]!.push({ startIndex: start, endIndex: end, scopes });
	}
	return out;
}

export interface TextTok {
	text: string;
	scopes: string;
}

// Flat list of non-whitespace tokens with space-joined scopes — find a token by exact text and
// inspect its scope chain.
export async function tokenize(src: string): Promise<TextTok[]> {
	const lineToks = await tokenizeLines(src);
	const lines = src.split('\n');
	const out: TextTok[] = [];
	for (let li = 0; li < lineToks.length; li++) {
		const line = lines[li] ?? '';
		for (const t of lineToks[li]) {
			const text = line.slice(t.startIndex, t.endIndex);
			if (text.trim()) {
				out.push({ text, scopes: t.scopes.join(' ') });
			}
		}
	}
	return out;
}

// offset → scopes[] lookup over a tokenized source — for checks whose target spans multiple
// tokens (the issue-case corpus looks up the scope at the middle of a substring occurrence).
export async function scopeLookup(src: string): Promise<(offset: number) => string[]> {
	const lineToks = await tokenizeLines(src);
	const lineStart: number[] = [];
	let acc = 0;
	for (const line of src.split('\n')) {
		lineStart.push(acc);
		acc += line.length + 1;
	}
	return (offset: number) => {
		let li = 0;
		while (li + 1 < lineStart.length && lineStart[li + 1] <= offset) li++;
		const col = offset - lineStart[li];
		for (const t of lineToks[li] ?? []) {
			if (col >= t.startIndex && col < t.endIndex) return t.scopes;
		}
		return [];
	};
}
