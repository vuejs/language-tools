// The template corpus of the template-parser oracle (scripts/template-oracle/compare.ts).
// (a) every `<template>` (default `lang`) of every `.vue` file under test-workspace/ and extensions/vscode/tests/;
// (b) the template sources in Vue's own parser specs (vuejs/core packages/compiler-core and compiler-dom
//     `__tests__/parse.spec.ts`), read from a directory given on the command line (not checked in).
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';

export interface CorpusEntry {
	id: string;
	source: string;
}

const repoRoot = path.resolve(import.meta.dirname, '../..');
const require = createRequire(import.meta.url);

function walk(dir: string, out: string[]) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules') {
			continue;
		}
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walk(full, out);
		}
		else if (entry.name.endsWith('.vue')) {
			out.push(full);
		}
	}
}

export function corpusA(): CorpusEntry[] {
	const { parse } = require(path.join(repoRoot, 'packages/language-core/lib/utils/parseSfc.js'));
	const files: string[] = [];
	walk(path.join(repoRoot, 'test-workspace'), files);
	walk(path.join(repoRoot, 'extensions/vscode/tests'), files);
	files.sort();
	const entries: CorpusEntry[] = [];
	for (const file of files) {
		const { descriptor } = parse(fs.readFileSync(file, 'utf8'));
		const template = descriptor.template;
		if (!template || (template.lang && template.lang !== 'html')) {
			continue;
		}
		entries.push({ id: path.relative(repoRoot, file), source: template.content });
	}
	return entries;
}

export function corpusB(specDir: string): CorpusEntry[] {
	const ts: typeof import('typescript') = require('typescript');
	const entries: CorpusEntry[] = [];
	const seen = new Set<string>();
	for (const name of fs.readdirSync(specDir).sort()) {
		const text = fs.readFileSync(path.join(specDir, name), 'utf8');
		const sf = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
		const visit = (node: import('typescript').Node) => {
			let literal: import('typescript').Node | undefined;
			if (ts.isCallExpression(node) && node.arguments.length) {
				const callee = node.expression.getText(sf);
				if (/^(?:baseParse|parse|parseWithOptions)$/.test(callee)) {
					literal = node.arguments[0];
				}
			}
			else if (ts.isPropertyAssignment(node) && node.name.getText(sf) === 'code') {
				literal = node.initializer;
			}
			if (literal && (ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal))) {
				const source = literal.text;
				if (!seen.has(source)) {
					seen.add(source);
					const line = sf.getLineAndCharacterOfPosition(literal.getStart(sf)).line + 1;
					entries.push({ id: `${name}:${line}`, source });
				}
			}
			ts.forEachChild(node, visit);
		};
		visit(sf);
	}
	return entries;
}
