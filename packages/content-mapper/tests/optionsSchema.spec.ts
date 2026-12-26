import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { toOptionDiagnostics } from '../lib/mapper/optionDiagnostics.js';
import { resolveVueCompilerOptions } from '../lib/options/compilerOptions.js';
import { builtInFormats, type RawVueCompilerOptions } from '../lib/types.js';

// The editor marks the options of a tsconfig by the schema of the extension, and the mapper by its own check. Both are
// given the same values here, so that what one accepts the other does not reject.

const values: Record<
	keyof RawVueCompilerOptions | 'languageFeatures',
	{ accepted: unknown[]; rejected: unknown[] }
> = {
	languageFeatures: { accepted: [true, false], rejected: ['no', 0] },
	target: { accepted: ['auto', 3.3, 3.4, 3.5, 3.6, 3.7, 99], rejected: ['3.5', 'latest', null] },
	format: { accepted: ['sfc', 'vitepress', 'petite-vue', 'format-of-a-plugin'], rejected: [1, null] },
	lib: { accepted: ['vue', '@vue/runtime-dom'], rejected: [1] },
	typesRoot: { accepted: ['types'], rejected: [1] },
	...booleans([
		'jsxSlots',
		'strictCssModules',
		'inferComponentDollarEl',
		'inferComponentDollarRefs',
		'inferTemplateDollarAttrs',
		'inferTemplateDollarEl',
		'inferTemplateDollarRefs',
		'inferTemplateDollarSlots',
		'vapor',
	]),
	resolveStyleClassNames: { accepted: [true, false, 'scoped'], rejected: ['module', 1] },
	fallthroughComponentNames: { accepted: [[], ['Foo']], rejected: ['Foo', [1], ['Foo', null]] },
	dataAttributes: { accepted: [[], ['data-*', 'v-[ab]']], rejected: ['data-*', [1], ['']] },
	optionsWrapper: { accepted: [[], ['(', ')']], rejected: ['()', ['('], ['(', ')', ';'], ['(', 1]] },
	macros: {
		accepted: [{}, { defineProps: ['defineProps', '$defineProps'], withDefaults: [] }],
		rejected: [[], { defineProps: '$defineProps' }, { defineProps: [1] }, { defineProp: ['$defineProp'] }],
	},
	composables: {
		accepted: [{}, { useSlots: ['useSlots'], useTemplateRef: [] }],
		rejected: [[], { useSlots: 'useSlots' }, { useSlots: [1] }, { useSlot: ['useSlot'] }],
	},
	plugins: {
		accepted: [[], ['missing', { name: 'missing', custom: 1 }]],
		rejected: ['missing', 5, [null], [1], [{}], [{ name: 5 }]],
	},
	vModelPropName: {
		accepted: [{}, { 'my-input': 'value', 'my-radio': false }],
		rejected: [[], { a: true }, { a: 1 }, { value: { 'my-input': true } }],
	},
};

function booleans<K extends string>(names: K[]) {
	return Object.fromEntries(
		names.map(name => [name, { accepted: [true, false], rejected: ['yes', 1, null] }]),
	) as Record<K, { accepted: unknown[]; rejected: unknown[] }>;
}

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const schemas = path.join(repoRoot, 'extensions/vscode/schemas');

/** The errors that VS Code, whose JSON service this is, shows at the options of a tsconfig. */
let getSchemaErrors: (options: Record<string, unknown>) => Promise<string[]>;

before(() => {
	const { getLanguageService, TextDocument } = createRequire(
		path.join(repoRoot, 'services/packages/json/package.json'),
	)(
		'vscode-json-languageservice',
	);
	const service = getLanguageService({
		workspaceContext: { resolveRelativePath: (relative: string, base: string) => new URL(relative, base).toString() },
		schemaRequestService: (uri: string) => fs.promises.readFile(fileURLToPath(uri), 'utf8'),
	});
	service.configure({
		schemas: [{
			fileMatch: ['*'],
			uri: pathToFileURL(path.join(schemas, 'vue-content-mapper-tsconfig.schema.json')).toString(),
		}],
	});
	getSchemaErrors = async options => {
		const document = TextDocument.create(
			'file:///tsconfig.json',
			'json',
			0,
			JSON.stringify({ contentMappers: [{ package: '@vue/content-mapper', options }] }),
		);
		const errors: { message: string }[] = await service.doValidation(document, service.parseJSONDocument(document));
		return errors.map(({ message }) => message);
	};
});

for (const [option, { accepted, rejected }] of Object.entries(values)) {
	test(`the schema and the check agree on ${option}, and a wrong value of it does not fail to resolve`, async () => {
		for (const value of accepted) {
			assert.deepStrictEqual(toOptionDiagnostics({ [option]: value }), [], JSON.stringify(value));
			assert.deepStrictEqual(await getSchemaErrors({ [option]: value }), [], JSON.stringify(value));
		}
		for (const value of rejected) {
			const diagnostics = toOptionDiagnostics({ [option]: value });
			assert.ok(diagnostics.length, `The check accepts ${JSON.stringify(value)}`);
			assert.ok(diagnostics.every(({ path }) => path[0] === option));
			assert.ok((await getSchemaErrors({ [option]: value })).length, `The schema accepts ${JSON.stringify(value)}`);
			resolveVueCompilerOptions(() => undefined, '/', { [option]: value });
		}
	});
}

test('the schema has the options that the check knows', () => {
	const read = (name: string) => JSON.parse(fs.readFileSync(path.join(schemas, name), 'utf8'));
	const mapperOptions = read('vue-content-mapper-options.schema.json').properties;
	assert.deepStrictEqual(
		[
			...Object.keys(read('vue-tsconfig.schema.json').definitions.vueCompilerOptions.properties),
			...Object.keys(mapperOptions),
		].sort(),
		Object.keys(values).sort(),
	);
	// what the editor offers for `format`, beside which it takes any name
	assert.deepStrictEqual(mapperOptions.format.anyOf[0].enum, builtInFormats);
});
