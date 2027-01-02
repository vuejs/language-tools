import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OptionDiagnosticCode, toOptionDiagnostics } from '../lib/mapper/optionDiagnostics.js';

test('accepts every documented option', () => {
	assert.deepStrictEqual(toOptionDiagnostics(undefined), []);
	assert.deepStrictEqual(toOptionDiagnostics({}), []);
	assert.deepStrictEqual(toOptionDiagnostics({ format: 'petite-vue' }), []);
	assert.deepStrictEqual(
		toOptionDiagnostics({
			languageFeatures: false,
			format: 'vitepress',
			target: 'auto',
			lib: 'vue',
			typesRoot: 'types',
			jsxSlots: true,
			resolveStyleClassNames: 'scoped',
			optionsWrapper: ['a', 'b'],
			dataAttributes: ['data-*'],
			macros: { defineProps: ['defineProps'] },
			plugins: ['@vue/plugin', { name: '@vue/plugin2', custom: 1 }],
			vModelPropName: { 'my-input': 'value', 'f-radio-field': false },
		}),
		[],
	);
});

test('reports options removed in v4 with a migration hint', () => {
	const diagnostics = toOptionDiagnostics({ strictTemplates: true, checkUnknownComponents: false });
	assert.strictEqual(diagnostics.length, 2);
	assert.deepStrictEqual({ path: diagnostics[0]!.path, code: diagnostics[0]!.code }, {
		path: ['strictTemplates'],
		code: OptionDiagnosticCode.RemovedOption,
	});
	assert.ok(diagnostics[0]!.messageText.includes(`Option 'strictTemplates' was removed in v4.`));
	assert.ok(diagnostics[1]!.messageText.includes('GlobalComponents'));
	assert.deepStrictEqual(toOptionDiagnostics({ resolveStyleImports: true }).map(({ path, code }) => ({ path, code })), [
		{
			path: ['resolveStyleImports'],
			code: OptionDiagnosticCode.RemovedOption,
		},
	]);
	assert.deepStrictEqual(
		toOptionDiagnostics({ htmlAttributes: ['aria-*'] }).map(({ path, code }) => ({ path, code })),
		[
			{
				path: ['htmlAttributes'],
				code: OptionDiagnosticCode.RemovedOption,
			},
		],
	);
	assert.deepStrictEqual(toOptionDiagnostics({ skipTemplateCodegen: true }).map(({ path, code }) => ({ path, code })), [
		{
			path: ['skipTemplateCodegen'],
			code: OptionDiagnosticCode.RemovedOption,
		},
	]);
});

const droppedEmptyKeys =
	`TypeScript 7 drops \`""\` keys from these options, so entries under \`""\` are missing; add them as \`false\`.`;

test('converts experimentalModelPropName to vModelPropName in its migration hint', () => {
	assert.deepStrictEqual(
		toOptionDiagnostics({
			experimentalModelPropName: {
				value: { input: { type: 'text' }, textarea: true, select: true, 'c2-input': true },
				checked: { 'c2-switch': true, 'c2-toggle': [{ type: 'checkbox' }] },
			},
		}),
		[{
			path: ['experimentalModelPropName'],
			messageText: `Option 'experimentalModelPropName' was removed in v4. Use \`vModelPropName\`, which maps each tag `
				+ `to the prop its \`v-model\` binds or \`false\` for none: {"c2-input":"value","c2-switch":"checked"}. `
				+ `Attribute conditions are not supported, so these tags need an entry of their own: 'c2-toggle'. `
				+ droppedEmptyKeys,
			code: OptionDiagnosticCode.RemovedOption,
		}],
	);
});

test('reports the prop-keyed shape and invalid entries of vModelPropName', () => {
	assert.deepStrictEqual(toOptionDiagnostics({ vModelPropName: { 'input-value': { 'v-checkbox': true } } }), [{
		path: ['vModelPropName'],
		messageText: `Option 'vModelPropName' maps each tag to the prop its \`v-model\` binds or \`false\` for none: `
			+ `{"v-checkbox":"input-value"}. ${droppedEmptyKeys}`,
		code: OptionDiagnosticCode.InvalidOptionType,
	}]);
	assert.deepStrictEqual(
		toOptionDiagnostics({ vModelPropName: { a: true, b: 1, c: 'value', d: false } }),
		['a', 'b'].map(tag => ({
			path: ['vModelPropName', tag],
			messageText: `Option 'vModelPropName' entries require a prop name or \`false\`.`,
			code: OptionDiagnosticCode.InvalidOptionType,
		})),
	);
	assert.deepStrictEqual(toOptionDiagnostics({ vModelPropName: [] }), [{
		path: ['vModelPropName'],
		messageText: `Option 'vModelPropName' requires an object.`,
		code: OptionDiagnosticCode.InvalidOptionType,
	}]);
});

test('reports unknown options and the removed vueCompilerOptions wrapper', () => {
	assert.deepStrictEqual(toOptionDiagnostics({ unknownOption: 1 }), [{
		path: ['unknownOption'],
		messageText: `Unknown option 'unknownOption'.`,
		code: OptionDiagnosticCode.UnknownOption,
	}]);
	assert.deepStrictEqual(
		toOptionDiagnostics({ isDataAttribute: true, globalTemplateContext: true }).map(diagnostic => diagnostic.code),
		[
			OptionDiagnosticCode.UnknownOption,
			OptionDiagnosticCode.UnknownOption,
		],
	);
	assert.deepStrictEqual(toOptionDiagnostics({ vueCompilerOptions: { target: 3.5 } }), [{
		path: ['vueCompilerOptions'],
		messageText:
			`Options are flattened in v4: pass them directly under the mapper's \`options\` instead of nesting them in \`vueCompilerOptions\`.`,
		code: OptionDiagnosticCode.UnknownOption,
	}]);
});

test('reports invalid option values with their path', () => {
	assert.deepStrictEqual(toOptionDiagnostics({ format: 1 }), [{
		path: ['format'],
		messageText: `Option 'format' requires 'sfc', 'vitepress', 'petite-vue' or a format of a plugin.`,
		code: OptionDiagnosticCode.InvalidOptionType,
	}]);
	assert.deepStrictEqual(
		toOptionDiagnostics({
			target: '3.5',
			typesRoot: 1,
			resolveStyleClassNames: 1,
			jsxSlots: 'yes',
			dataAttributes: 'data-*',
			macros: [],
			optionsWrapper: ['a', 1],
			plugins: [{ name: 5 }, 'ok', 1],
		}),
		[
			{
				path: ['target'],
				messageText: `Option 'target' requires a number or 'auto'.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['typesRoot'],
				messageText: `Option 'typesRoot' requires a string.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['resolveStyleClassNames'],
				messageText: `Option 'resolveStyleClassNames' requires a boolean or 'scoped'.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['jsxSlots'],
				messageText: `Option 'jsxSlots' requires a boolean.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['dataAttributes'],
				messageText: `Option 'dataAttributes' requires an array.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['macros'],
				messageText: `Option 'macros' requires an object.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['optionsWrapper'],
				messageText: `Option 'optionsWrapper' requires an array of strings.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['plugins', 0, 'name'],
				messageText: `Option 'name' requires a string.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
			{
				path: ['plugins', 2],
				messageText: `Option 'plugins' entries require a string or an object.`,
				code: OptionDiagnosticCode.InvalidOptionType,
			},
		],
	);
});

test('reports the parts of lists and maps that have no effect with their path', () => {
	assert.deepStrictEqual(
		toOptionDiagnostics({
			fallthroughComponentNames: ['a', 1],
			dataAttributes: ['data-*', ''],
			optionsWrapper: ['a('],
			macros: { defineProps: 'x', defineProp: ['x'] },
			composables: { useSlots: [1], useSlot: ['x'] },
			languageFeatures: 'no',
		}).map(({ path, messageText, code }) => [path.join('.'), messageText, code]),
		[
			[
				'fallthroughComponentNames.1',
				`Option 'fallthroughComponentNames' entries require a string.`,
				OptionDiagnosticCode.InvalidOptionType,
			],
			[
				'dataAttributes.1',
				`Option 'dataAttributes' entries require a glob pattern.`,
				OptionDiagnosticCode.InvalidOptionType,
			],
			[
				'optionsWrapper',
				`Option 'optionsWrapper' requires the code before and the code after the component options, or an empty array for none.`,
				OptionDiagnosticCode.InvalidOptionType,
			],
			[
				'macros.defineProps',
				`The calls of the macro 'defineProps' are not a list of names.`,
				OptionDiagnosticCode.InvalidOptionType,
			],
			['macros.defineProp', `'defineProp' is not a macro.`, OptionDiagnosticCode.UnknownOption],
			[
				'composables.useSlots',
				`The calls of the composable 'useSlots' are not a list of names.`,
				OptionDiagnosticCode.InvalidOptionType,
			],
			['composables.useSlot', `'useSlot' is not a composable.`, OptionDiagnosticCode.UnknownOption],
			['languageFeatures', `Option 'languageFeatures' requires a boolean.`, OptionDiagnosticCode.InvalidOptionType],
		],
	);
});

test('takes the names of the members of every object for unknown options', () => {
	assert.deepStrictEqual(toOptionDiagnostics({ constructor: 1 }), [{
		path: ['constructor'],
		messageText: `Unknown option 'constructor'.`,
		code: OptionDiagnosticCode.UnknownOption,
	}]);
});
