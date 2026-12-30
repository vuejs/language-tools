import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { after, test } from 'node:test';
import type { API } from 'typescript/sync' with { 'resolution-mode': 'import' };
import { createIRPipeline } from '../lib/ir/irPipeline.js';
import { createVueSource, type VueSource } from '../lib/ir/vueSource.js';
import { resolveMapperOptions } from '../lib/mapper/mapperOptions.js';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import { readFileIfExists } from '../lib/options/readFileIfExists.js';
import {
	type PlacedScopePart,
	type TemplateBlockScope,
	type TemplateExpression,
	type TemplateScope,
} from '../lib/template/templateScope.js';
import type { TypeScript } from '../lib/types.js';
import { loadTypeScript } from '../typescript.js';
import { createSource, generateFromSource, repositoryRoot } from './utils.ts';

const require = createRequire(import.meta.url);

const workspace = path.join(repositoryRoot, 'test-workspace');
const { API: TypeScriptAPI }: { API: typeof API } = require('typescript/sync');
const api = new TypeScriptAPI();
after(() => api.close());

interface MapperEntry {
	package: string;
	extensions?: string[];
	options?: Record<string, unknown>;
}

function readContentMappers(configFile: string): MapperEntry[] | undefined {
	const config = api.readConfigFile(configFile).config as
		| { contentMappers?: MapperEntry[]; extends?: unknown }
		| undefined;
	if (config?.contentMappers) {
		return config.contentMappers;
	}
	if (typeof config?.extends === 'string') {
		return readContentMappers(path.resolve(path.dirname(configFile), config.extends));
	}
}

/** The nearest tsconfig with a `@vue/content-mapper` entry for the file, as the TypeScript 7.1 project would pick. */
function findMapperEntry(fileName: string): [configFile: string | undefined, entry: MapperEntry | undefined] {
	for (let dir = path.dirname(fileName); dir.startsWith(workspace); dir = path.dirname(dir)) {
		const configFile = path.join(dir, 'tsconfig.json');
		if (fs.existsSync(configFile)) {
			const entry = readContentMappers(configFile)
				?.filter(entry => entry.package === '@vue/content-mapper')
				.find(entry => entry.extensions?.some(extension => fileName.endsWith(extension)));
			if (entry) {
				return [configFile, entry];
			}
		}
	}
	return [undefined, undefined];
}

// its plugin makes the code generation throw, which failed-codegen.spec.ts checks
const failedCodegen = path.join(workspace, 'tsc/_failed_#6456/main.vue');

function findVueFiles(dir: string): string[] {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			return entry.name === 'node_modules' ? [] : findVueFiles(fullPath);
		}
		return entry.name.endsWith('.vue') ? [fullPath] : [];
	}).sort();
}

/** The generated code of `root`, and the entries of its template scope that the code generation read. */
function generateWithReads(root: VueSource) {
	const templateScope = root.analysis.getTemplateScope();
	const reads = new Set<TemplateExpression | TemplateBlockScope>();
	const track = <K, V extends TemplateExpression | TemplateBlockScope>(map: ReadonlyMap<K, V>) => {
		const get = map.get.bind(map);
		Object.defineProperty(map, 'get', {
			value: (key: K) => {
				const value = get(key);
				if (value) {
					reads.add(value);
				}
				return value;
			},
		});
	};
	track(templateScope.blockScopes);
	getParts(templateScope).forEach(({ part }) => track(part.expressions));
	// an element that an edit moves keeps its code, whatever lines and columns it has then
	const positionReads = new Set<string>();
	let isGenerating = false;
	trackPositions(root.ir.template?.ast, key => isGenerating && positionReads.add(new Error(key).stack!));
	isGenerating = true;
	const text = getText(root);
	isGenerating = false;
	return { templateScope, reads, text, positionReads };
}

/** Calls `onRead` for each read of a line or a column of the nodes of `value`. */
function trackPositions(value: unknown, onRead: (key: string) => void, seen = new Set<unknown>()) {
	if (typeof value !== 'object' || !value || seen.has(value)) {
		return;
	}
	seen.add(value);
	for (const [key, child] of Object.entries(value)) {
		if (key === 'line' || key === 'column') {
			Object.defineProperty(value, key, { configurable: true, get: () => (onRead(key), child) });
		}
		else {
			trackPositions(child, onRead, seen);
		}
	}
}

function getText(root: VueSource) {
	return generateFromSource(root).text;
}

/** What each block scope has, in the node that it belongs to and in the ones that are entered in that. */
function getParts({ blockScopes, scopeParts, placedParts }: TemplateScope): PlacedScopePart[] {
	const placed = [...placedParts.values()].flat();
	const parts = new Set(placed.map(({ part }) => part));
	return [
		...placed,
		// those of the styles
		...[...blockScopes.values(), ...scopeParts.values()].filter(part => !parts.has(part)).map(part => ({
			part,
			start: 0,
		})),
	];
}

function getEntries(templateScope: TemplateScope) {
	return [
		...getParts(templateScope).flatMap(({ start, part: { expressions } }) =>
			[...expressions].map(([offset, expression]) => [`${start + offset} ${expression.code}`, expression] as const)
		),
		...[...templateScope.blockScopes].map(([owner, scope]) =>
			[`block scope at ${'loc' in owner ? owner.loc.start.offset : 0}`, scope] as const
		),
	];
}

test('the code generation reads the scope of every expression and block scope that the template scope walks, and no line', () => {
	const files = findVueFiles(workspace).filter(fileName => fileName !== failedCodegen);
	const unread: string[] = [];
	let expressions = 0;

	for (const fileName of files) {
		const [configFile, entry] = findMapperEntry(fileName);
		const { vueOptions } = resolveMapperOptions(readFileIfExists, configFile, entry?.options);
		const content = fs.readFileSync(fileName, 'utf8');
		const { templateScope, reads, positionReads } = generateWithReads(createSource(fileName, content, vueOptions));
		assert.deepStrictEqual([...positionReads], [], fileName);
		for (const [name, value] of getEntries(templateScope)) {
			expressions++;
			if (!reads.has(value)) {
				unread.push(`${path.relative(workspace, fileName)}: ${name}`);
			}
		}
	}

	assert.ok(files.length > 400);
	assert.ok(expressions > 1500);
	assert.deepStrictEqual(unread, []);
});

const source = `
<script setup lang="ts">
const list = [1];
let value = 1;
</script>

<template>
	<div v-for="item in list" @click="list; item">{{value + item}}</div>
</template>
`;

/** A root with its own IR, which the tests may change: the IR of a file is shared by the roots of its content. */
function createSourceRoot(name: string) {
	return createSource(
		`/${name}.vue`,
		`${source}<!-- ${name} -->\n`,
		resolveMapperOptions(readFileIfExists, undefined, undefined).vueOptions,
	);
}

/** The expressions whose code has `code`, each with all of its node and its offset there. */
function getExpressions(root: VueSource, code: string) {
	return getParts(root.analysis.getTemplateScope()).flatMap(({ part: { expressions } }) =>
		[...expressions].filter(([, expression]) => expression.code.includes(code))
			.map(([offset, expression]) => ({ expressions, offset, expression }))
	);
}

// as the body of a pug mixin that is called in a `v-for` and after it, here in the order of the block scopes
test('an expression that the HTML of a template language has twice is analyzed in the scope of each', () => {
	const { vueOptions } = resolveMapperOptions(readFileIfExists, undefined, undefined);
	const root = createSource(
		'/twice.vue',
		`<script setup lang="ts"></script>\n<template lang="twice"><p v-for="item in [1]">{{ item }}</p></template>`,
		{
			...vueOptions,
			plugins: [{
				name: 'twice',
				file: '/twice.js',
				config: {},
				module: {
					ir: {
						templateCompilers: {
							twice: (template: string) => ({
								pieces: [
									{ start: 0, end: template.length },
									{ start: template.indexOf('{{'), end: template.indexOf('</p>') },
								],
							}),
						},
					},
				},
			}],
		},
	);
	assert.deepStrictEqual(
		getExpressions(root, 'item')
			.map(({ expression: { references } }) =>
				references.filter(({ name }) => name).map(({ name, local }) => [name, local])
			),
		[[['item', false]], [['item', true]]],
	);
	assert.match(getText(root), /\( item \);[^]*\(  __VLS_ctx\.item \);/);
});

test('the code generation fails for an expression that the template scope does not walk', () => {
	const root = createSourceRoot('missing');
	const start = source.indexOf('value + item') - root.ir.template!.offset;
	const { expressions, offset } = getExpressions(root, 'value + item')[0]!;
	assert.strictEqual(expressions.delete(offset), true);

	assert.throws(
		() => getText(root),
		(error: Error) =>
			error.message.includes(`The template scope has no expression \`value + item\` at offset ${start} of template.`),
	);
});

test('the code generation reads the locals and the members of a template expression from the template scope', () => {
	const original = getText(createSourceRoot('references'));
	assert.ok(original.includes(` __VLS_helpers.unwrap(value, null! as import('vue').Ref<unknown>)[0]  + item`));

	const root = createSourceRoot('changedReferences');
	const [value, item] = getExpressions(root, 'value + item')[0]!.expression.references;
	assert.deepStrictEqual([value!.name, value!.local, item!.name, item!.local], ['value', false, 'item', true]);
	value!.local = true;
	item!.member = false;

	const text = getText(root);
	assert.ok(text.includes(`(value + item);`));
	// a member claims its characters with an access of its own, and its start in the one of all members
	assert.strictEqual(
		text.split('__VLS_scope.').length,
		original.split('__VLS_scope.').length - 1,
	);
});

test('the code generation reads the block scopes of the template from the template scope', () => {
	const original = getText(createSourceRoot('blockScopes'));
	assert.ok(original.includes(`{ item?: any }, null! as { item: typeof item })`));

	const root = createSourceRoot('changedBlockScopes');
	const [, forNode] = [...root.analysis.getTemplateScope().blockScopes].find(([owner]) =>
		'type' in owner && owner.type === CompilerDOM.NodeTypes.FOR
	)!;
	forNode.names = { ...forNode.names, locals: [...forNode.names.locals, 'extra'] };

	assert.ok(getText(root).includes(`null! as { item: typeof item; extra: typeof extra })`));
});

// the code reads each local that a block scope lists, so that TypeScript does not report it as unused
test('a block scope lists no variable that only the reads of others with its name reference', () => {
	const { vueOptions } = resolveMapperOptions(readFileIfExists, undefined, undefined);
	const getLocals = (template: string) => {
		const root = createSource('/hidden.vue', `<template>${template}</template>`, vueOptions);
		return [...root.analysis.getTemplateScope().blockScopes].slice(1).map(([, { names }]) => names.locals);
	};
	assert.deepStrictEqual(getLocals('{{ a }}<Foo v-slot="{ a }"><i /></Foo>'), [[]]);
	assert.deepStrictEqual(getLocals('<Foo v-slot="{ a }">{{ a }}<Bar v-slot="{ a }"><i /></Bar></Foo>'), [['a'], []]);
	assert.deepStrictEqual(getLocals('<Foo v-slot="{ a }">{{ a }}<Bar v-slot="{ b }"><i /></Bar></Foo>'), [['a'], ['a']]);
	assert.deepStrictEqual(getLocals('{{ a }}<Foo v-slot="{ a }">{{ a }}</Foo>'), [['a']]);
});

test('a read of a variable has the place where the innermost block scope around it declares the variable', () => {
	const { vueOptions } = resolveMapperOptions(readFileIfExists, undefined, undefined);
	const template =
		'<p v-for="a in c"><i>{{ a }}</i><Foo v-for="b in a" v-slot="{ a, d = b }"><u><i :a>{{ c + d }}</i></u></Foo></p>';
	const root = createSource('/declared.vue', `<template>${template}</template>`, vueOptions);
	assert.deepStrictEqual(
		root.analysis.getTemplateScope().variableAccesses.map(({ name, offset, declaration }) => [
			template.slice(offset, offset + 3),
			name,
			declaration === undefined ? undefined : template.slice(declaration, declaration + 6),
		]),
		[
			['c">', 'c', undefined],
			['a }', 'a', 'a in c'],
			['a" ', 'a', 'a in c'],
			['b }', 'b', 'b in a'],
			['a>{', 'a', '{ a, d'],
			['c +', 'c', undefined],
			['d }', 'd', '{ a, d'],
		],
	);
});

test('the expressions of a template take two requests to the parser, and an edit sends only the changed one', () => {
	const loaded = loadTypeScript();
	let requests: string[][] = [];
	const ts: TypeScript = {
		...loaded,
		createSourceFile(fileName, sourceText, _languageVersion, _setParentNodes, scriptKind) {
			return ts.createSourceFiles([{ fileName, sourceText, scriptKind }])[0]!;
		},
		createSourceFiles(files) {
			requests.push(files.map(file => file.sourceText));
			return loaded.createSourceFiles(files);
		},
	};
	// each kind of expression that is read from its syntax tree
	const content = `<script setup lang="ts">const a = { b: 1 }</script>
<template>
	<Comp v-if="a.b" :is="a.b" v-model="a.b" v-my-dir:[a.b]="a.b" :[a.b]="a.b" @[a.b]="a.b++">
		<template #[a.b]="{ c = a.b, d }: { c?: number, d: number }">{{ c + d }}</template>
	</Comp>
	<div v-else-if="a['b']" v-for="{ e = a.b + 1 } in [a]" :class="{ foo: a.b }" @click="() => e" @input="a.b++" />
	<!-- @vue-skip -->
	<div :class="['bar']" />
</template>
<style scoped>.foo { width: v-bind('a.b') }</style>`;
	const options = getDefaultCompilerOptions();
	const source = createVueSource(ts, options, createIRPipeline(ts, options), '/a.vue', content);
	assert.ok(source.ir.scriptSetup!.ast);
	requests = [];
	getText(source);
	// the second one has what the first one decides: the default of the alias, and the handler that is a function
	assert.deepStrictEqual(requests.slice(1), [['a.b + 1', '(() => e)']]);

	source.update(content.replace('c + d', 'c - d'));
	requests = [];
	getText(source);
	assert.deepStrictEqual(requests, [['( c - d );\n']]);
});
