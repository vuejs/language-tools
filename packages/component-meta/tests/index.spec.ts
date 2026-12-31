import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, describe, test } from 'node:test';
import {
	type ComponentMeta,
	createChecker,
	type Declaration,
	getComponentMeta,
	getExportNames,
	type TypeId,
} from '../index.js';
import { getComponentMetaOfType } from '../lib/componentMeta.js';
import { resolveDefaultOptionExpression } from '../lib/scriptSetup.js';

const workspace = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
const runtimeCore = 'runtime-core.d.ts';

/** A readable form of a type: its structure, the text of leaves and external types, cut at cycles. */
function print(meta: ComponentMeta, id: TypeId, seen = new Set<TypeId>()): unknown {
	const type = meta.types[id]!;
	if (seen.has(id)) {
		return `<cycle ${type.text}>`;
	}
	seen = new Set(seen).add(id);
	switch (type.kind) {
		case 'primitive':
		case 'literal':
			return type.text;
		case 'external':
			return `<external ${type.text} @ ${type.declaration && path.basename(type.declaration.file)}>`;
		case 'union':
			return { union: type.types.map(t => print(meta, t, seen)) };
		case 'array':
			return { array: print(meta, type.element, seen) };
		case 'tuple':
			return { tuple: type.elements.map(t => print(meta, t, seen)) };
		case 'object':
			return Object.fromEntries(
				type.properties.map(p => [p.name + (p.optional ? '?' : ''), print(meta, p.type, seen)]),
			);
		case 'function':
			return {
				parameters: Object.fromEntries(
					type.parameters.map(p => [
						(p.rest ? '...' : '') + p.name + (p.optional ? '?' : ''),
						print(meta, p.type, seen),
					]),
				),
				returns: print(meta, type.returns, seen),
			};
	}
}

/** Members by name, with their types printed and line endings normalized, without their declarations. */
function members<T extends { name: string; type: TypeId; declarations: Declaration[] }>(
	meta: ComponentMeta,
	list: T[],
) {
	return normalize(
		Object.fromEntries(
			list.map(({ name, type, declarations: _, ...rest }) => [name, { ...rest, type: print(meta, type) }]),
		),
	);
}

/**
 * The declarations of members by name, each as its file relative to the workspace and its source text, or as its file
 * name outside of the workspace.
 */
function declarations(list: { name: string; declarations: Declaration[] }[]) {
	return Object.fromEntries(list.map(member => [
		member.name,
		member.declarations.map(({ file, start, end }) => {
			const relative = path.relative(workspace, file);
			if (relative.startsWith('..')) {
				return path.basename(file);
			}
			const text = fs.readFileSync(file, 'utf8').slice(start, end).replace(/\r\n/g, '\n');
			return `${relative.replace(/\\/g, '/')}: ${text}`;
		}),
	]));
}

/** The props declared by the component, by name. */
function props(meta: ComponentMeta) {
	return members(meta, declaredProps(meta).map(({ global: _, ...prop }) => prop));
}

function declaredProps(meta: ComponentMeta) {
	return meta.props.filter(p => !p.global);
}

function normalize<T>(value: T): T {
	return JSON.parse(JSON.stringify(value).replace(/\\r\\n/g, '\\n'));
}

describe('vue-component-meta', async () => {
	const checker = await createChecker(path.join(workspace, 'tsconfig.json'));
	after(() => checker.close());
	const getMeta = (fileName: string, exportName?: string) =>
		checker.getComponentMeta(path.join(workspace, fileName), exportName);

	test('empty-component', async () => {
		const meta = await getMeta('empty-component/component.vue');

		assert.deepStrictEqual(meta.props.map(prop => prop.name), [
			'key',
			'ref',
			'ref_for',
			'ref_key',
			'onVue:beforeMount',
			'onVue:mounted',
			'onVue:beforeUpdate',
			'onVue:updated',
			'onVue:beforeUnmount',
			'onVue:unmounted',
			'class',
			'style',
		]);
		assert.strictEqual(meta.props.every(prop => prop.global && !prop.required), true);
		assert.strictEqual(
			meta.props.every(prop => prop.declarations.map(d => path.basename(d.file)).join() === runtimeCore),
			true,
		);
		assert.deepStrictEqual(meta.events, []);
		assert.deepStrictEqual(meta.slots, []);
		assert.deepStrictEqual(meta.exposed, []);
	});

	test('reference-type-model', async () => {
		const meta = await getMeta('reference-type-model/component.vue');

		assert.deepStrictEqual(props(meta), {
			modelValue: { required: true, description: 'required number modelValue', tags: [], type: 'number' },
			foo: {
				required: false,
				default: 'false',
				description: 'optional boolean foo with default false',
				tags: [],
				type: { union: ['undefined', 'false', 'true'] },
			},
			bar: {
				required: false,
				description: 'optional string bar with lazy and trim modifiers',
				tags: [],
				type: { union: ['undefined', 'string'] },
			},
			barModifiers: {
				required: false,
				description: '',
				tags: [],
				type: { union: ['undefined', '<external Partial<Record<"lazy" | "number" | "trim", true>> @ lib.es5.d.ts>'] },
			},
		});
		assert.deepStrictEqual(members(meta, meta.events), {
			'update:modelValue': {
				description: '',
				tags: [],
				type: { parameters: { value: 'number' }, returns: 'void' },
			},
			'update:foo': {
				description: '',
				tags: [],
				type: { parameters: { value: 'boolean' }, returns: 'void' },
			},
			'update:bar': {
				description: '',
				tags: [],
				type: { parameters: { value: { union: ['undefined', 'string'] } }, returns: 'void' },
			},
		});
		// the name of a `defineModel` declares its prop; the default model and the modifiers have no name in the source
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			modelValue: [],
			foo: [`reference-type-model/component.vue: 'foo'`],
			bar: [`reference-type-model/component.vue: 'bar'`],
			barModifiers: [],
		});
		assert.deepStrictEqual(declarations(meta.events), {
			'update:bar': [`reference-type-model/component.vue: 'bar'`],
			'update:foo': [`reference-type-model/component.vue: 'foo'`],
			'update:modelValue': [],
		});
	});

	test('reference-type-props', async () => {
		const meta = await getMeta('reference-type-props/component.vue');
		const nestedProps = { nestedProp: 'string' };

		assert.deepStrictEqual(props(meta), {
			foo: {
				required: true,
				description: 'string foo',
				tags: [
					{ name: 'default', text: '"rounded"' },
					{ name: 'since', text: 'v1.0.0' },
					{ name: 'see', text: 'https://vuejs.org/' },
					{
						name: 'example',
						text: '```vue\n<template>\n  <component foo="straight" />\n</template>\n```',
					},
				],
				type: 'string',
			},
			bar: {
				required: false,
				default: '1',
				description: 'optional number bar',
				tags: [],
				type: { union: ['undefined', 'number'] },
			},
			baz: {
				required: false,
				default: `['foo', 'bar']`,
				description: 'string array baz',
				tags: [],
				type: { union: ['undefined', { array: 'string' }] },
			},
			union: {
				required: true,
				description: 'required union type',
				tags: [],
				type: { union: ['string', 'number'] },
			},
			unionOptional: {
				required: false,
				description: 'optional union type',
				tags: [],
				type: { union: ['undefined', 'string', 'number'] },
			},
			nested: { required: true, description: 'required nested object', tags: [], type: nestedProps },
			nestedIntersection: {
				required: true,
				description: 'required nested object with intersection',
				tags: [],
				type: { nestedProp: 'string', additionalProp: 'string' },
			},
			nestedOptional: {
				required: false,
				description: 'optional nested object',
				tags: [],
				type: { union: ['undefined', nestedProps, nestedProps] },
			},
			array: { required: true, description: 'required array object', tags: [], type: { array: nestedProps } },
			arrayOptional: {
				required: false,
				description: 'optional array object',
				tags: [],
				type: { union: ['undefined', { array: nestedProps }] },
			},
			enumValue: {
				required: true,
				description: 'enum value',
				tags: [],
				type: { union: ['MyEnum.Small', 'MyEnum.Medium', 'MyEnum.Large'] },
			},
			stringEnumValue: {
				required: true,
				description: 'string enum value',
				tags: [],
				type: { union: ['MyStringEnum.Small', 'MyStringEnum.Medium', 'MyStringEnum.Large'] },
			},
			namespaceType: { required: true, description: 'namespace type', tags: [], type: {} },
			literalFromContext: {
				required: true,
				description: 'literal type alias that require context',
				tags: [],
				type: { union: ['"Addons"', '"Content"', '"Display"', '"Forms"', '"Interaction"', '"Uncategorized"'] },
			},
			inlined: { required: true, description: '', tags: [], type: { foo: 'string' } },
			recursive: {
				required: true,
				description: '',
				tags: [],
				type: { recursive: '<cycle MyNestedRecursiveProps>' },
			},
		});
		const myProps = (text: string) => [`reference-type-props/my-props.ts: ${text}`];
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			foo: myProps('foo: string;'),
			bar: myProps('bar?: number;'),
			baz: myProps('baz?: string[];'),
			union: myProps('union: string | number;'),
			unionOptional: myProps('unionOptional?: string | number;'),
			nested: myProps('nested: MyNestedProps;'),
			nestedIntersection: myProps(
				'nestedIntersection: MyNestedProps & {\n\t\t/**\n\t\t * required additional property\n\t\t */\n\t\tadditionalProp: string;\n\t};',
			),
			nestedOptional: myProps('nestedOptional?: MyNestedProps | MyIgnoredNestedProps;'),
			array: myProps('array: MyNestedProps[];'),
			arrayOptional: myProps('arrayOptional?: MyNestedProps[];'),
			enumValue: myProps('enumValue: MyEnum;'),
			stringEnumValue: myProps('stringEnumValue: MyStringEnum;'),
			namespaceType: myProps('namespaceType: MyNamespace.MyType;'),
			literalFromContext: myProps('literalFromContext: MyCategories;'),
			inlined: myProps('inlined: { foo: string };'),
			recursive: myProps('recursive: MyNestedRecursiveProps;'),
		});
	});

	test('reference-type-props: texts and documentation of nested types', async () => {
		const meta = await getMeta('reference-type-props/component.vue');
		const prop = (name: string) => meta.types[meta.props.find(p => p.name === name)!.type]!;

		const nested = prop('nested');
		const nestedPropType = nested.kind === 'object' ? nested.properties[0]?.type : undefined;
		assert.strictEqual(typeof nestedPropType, 'number');
		assert.deepStrictEqual(nested, {
			text: 'MyNestedProps',
			kind: 'object',
			properties: [
				{ name: 'nestedProp', optional: false, description: 'nested prop documentation', type: nestedPropType },
			],
		});
		const intersection = prop('nestedIntersection');
		assert.strictEqual(intersection.text, 'MyNestedProps & { additionalProp: string; }');
		assert.deepStrictEqual(intersection.kind === 'object' && intersection.properties.map(p => p.description), [
			'nested prop documentation',
			'required additional property',
		]);
		assert.strictEqual(prop('enumValue').text, 'MyEnum');
		assert.strictEqual(
			prop('literalFromContext').text,
			'"Addons" | "Content" | "Display" | "Forms" | "Interaction" | "Uncategorized"',
		);
	});

	test('an intersection with a primitive is a primitive, and one with `object` is an object', async () => {
		const meta = await getMeta('reference-type-props/component-intersections.vue');
		assert.deepStrictEqual(
			Object.fromEntries(declaredProps(meta).map(prop => [prop.name, print(meta, prop.type)])),
			{
				size: { union: ['"lg"', '"sm"', 'string & {}'] },
				id: 'string & { __brand: "id"; }',
				count: 'number & {}',
				path: '`/${string}` & { __brand: "path"; }',
				code: 'Uppercase<string> & { __brand: "code"; }',
				symbol: 'typeof key & { __brand: "symbol"; }',
				item: { a: 'string', b: 'number' },
				target: { b: 'number' },
			},
		);
	});

	test('reference-type-props-destructured', async () => {
		const componentPath = path.join(workspace, 'reference-type-props/component-destructure.vue');
		const meta = await checker.getComponentMeta(componentPath);

		assert.deepStrictEqual(props(meta), {
			text: { required: true, default: `'foobar'`, description: '', tags: [], type: 'string' },
		});

		const text = meta.props.find(prop => prop.name === 'text')!;
		assert.strictEqual(text.declarations.length, 1);
		const [{ file, start, end }] = text.declarations as [Declaration];
		assert.strictEqual(path.relative(workspace, file), path.join('reference-type-props', 'component-destructure.vue'));
		assert.strictEqual(fs.readFileSync(componentPath, 'utf8').slice(start, end), 'text: string;');
	});

	test('reference-type-props-non-ascii-default', async () => {
		const meta = await getMeta('reference-type-props/component-non-ascii.vue');

		assert.partialDeepStrictEqual(props(meta).label, { required: false, default: `'こんにちは'` });
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			label: ['reference-type-props/component-non-ascii.vue: label?: string;'],
		});
	});

	test('reference-type-props-escaped-names', async () => {
		const meta = await getMeta('reference-type-props/component-escaped-names.vue');

		assert.partialDeepStrictEqual(props(meta).color, { default: `'red'` });
		assert.partialDeepStrictEqual(props(meta).size, { default: '1' });
		assert.partialDeepStrictEqual(props(meta).text, { default: `'t'` });
	});

	test('reference-type-props-block-default', async () => {
		const meta = await getMeta('reference-type-props/component-block-default.vue');

		assert.partialDeepStrictEqual(props(meta).expression, { default: '[1]' });
		assert.partialDeepStrictEqual(props(meta).returned, { default: '[2]' });
		assert.partialDeepStrictEqual(props(meta).statements, {
			default: '() => {\n\t\tconst value = [3];\n\t\treturn value;\n\t}',
		});
		assert.partialDeepStrictEqual(props(meta).method, { default: '[4]' });
		assert.partialDeepStrictEqual(props(meta).functionExpression, { default: '[5]' });
		assert.partialDeepStrictEqual(props(meta).model, { default: '[6]' });
		assert.deepStrictEqual(members(meta, meta.events)['update:model']?.type, {
			parameters: { value: { array: 'number' } },
			returns: 'void',
		});
	});

	test('reference-type-props-js', async () => {
		const meta = await getMeta('reference-type-props/component-js.vue');
		const optionalString = { union: ['undefined', 'string'] };

		assert.deepStrictEqual(props(meta), {
			foo: { required: true, description: '', tags: [], type: 'string' },
			bar: { required: false, default: `'BAR'`, description: '', tags: [], type: optionalString },
			baz: { required: false, description: '', tags: [], type: optionalString },
			xfoo: { required: true, description: '', tags: [], type: 'string' },
			xbar: { required: false, description: '', tags: [], type: optionalString },
			xbaz: { required: false, description: '', tags: [], type: optionalString },
		});
		const componentJs = (text: string) => [`reference-type-props/component-js.vue: ${text}`];
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			foo: componentJs('foo: {\n\t\ttype: String,\n\t\trequired: true\n\t}'),
			bar: componentJs(`bar: {\n\t\ttype: String,\n\t\tdefault: 'BAR',\n\t}`),
			baz: componentJs('baz: {\n\t\ttype: String\n\t}'),
			xfoo: componentJs('xfoo: StringRequired'),
			xbar: componentJs('xbar: StringEmpty'),
			xbaz: componentJs('xbaz: StringUndefined'),
		});
	});

	test('reference-type-props-js-setup', async () => {
		const meta = await getMeta('reference-type-props/component-js-setup.vue');
		const optionalString = { union: ['undefined', 'string'] };

		assert.deepStrictEqual(props(meta), {
			foo: { required: true, description: '', tags: [], type: 'string' },
			bar: { required: false, default: `'BAR'`, description: '', tags: [], type: optionalString },
			baz: { required: false, description: '', tags: [], type: optionalString },
			xfoo: { required: true, description: '', tags: [], type: 'string' },
			xbar: { required: false, description: '', tags: [], type: optionalString },
			xbaz: { required: false, description: '', tags: [], type: optionalString },
			hello: {
				required: false,
				default: `'Hello'`,
				description: 'The hello property.',
				tags: [{ name: 'since', text: 'v1.0.0' }],
				type: optionalString,
			},
			numberOrStringProp: {
				required: false,
				default: '42',
				description: '',
				tags: [],
				type: { union: ['undefined', 'string', 'number'] },
			},
			arrayProps: {
				required: false,
				default: '[42, 43, 44]',
				description: '',
				tags: [],
				type: { union: ['undefined', { array: 'unknown' }] },
			},
		});
		const componentJsSetup = (text: string) => [`reference-type-props/component-js-setup.vue: ${text}`];
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			foo: componentJsSetup('foo: {\n    type: String,\n    required: true\n  }'),
			bar: componentJsSetup(`bar: {\n    type: String,\n    default: 'BAR'\n  }`),
			baz: componentJsSetup('baz: {\n    type: String\n  }'),
			xfoo: componentJsSetup('xfoo: StringRequired'),
			xbar: componentJsSetup('xbar: StringEmpty'),
			xbaz: componentJsSetup('xbaz: StringUndefined'),
			hello: componentJsSetup(`hello: {\n    type: String,\n    default: 'Hello'\n  }`),
			numberOrStringProp: componentJsSetup('numberOrStringProp: {\n    type: [Number, String],\n    default: 42\n  }'),
			arrayProps: componentJsSetup('arrayProps: {\n    type: Array,\n    default: () => [42, 43, 44]\n  }'),
		});
	});

	test('reference-type-events', async () => {
		const meta = await getMeta('reference-type-events/component.vue');

		assert.deepStrictEqual(members(meta, meta.events), {
			foo: {
				description: '',
				tags: [],
				type: { parameters: { 'data?': { union: ['undefined', { foo: 'string' }] } }, returns: 'void' },
			},
			bar: {
				description: '',
				tags: [],
				type: { parameters: { value: { arg1: 'number', 'arg2?': 'any' } }, returns: 'void' },
			},
			baz: { description: '', tags: [], type: { parameters: {}, returns: 'void' } },
		});
		assert.deepStrictEqual(meta.events.map(event => meta.types[event.type]!.text), [
			'(value: { arg1: number; arg2?: any; }) => void',
			'() => void',
			'(data?: { foo: string; } | undefined) => void',
		]);
		// the props of the events are not props of the component
		assert.deepStrictEqual(meta.props.filter(prop => !prop.global), []);
		const file = 'reference-type-events/my-events.ts';
		assert.deepStrictEqual(declarations(meta.events), {
			foo: [`${file}: (event: MyEventsFoo, data?: { foo: string }): void;`],
			bar: [`${file}: (event: 'bar', value: { arg1: number; arg2?: any }): void;`],
			baz: [`${file}: (e: 'baz'): void;`],
		});
	});

	test('reference-type-events w/ documentation', async () => {
		const meta = await getMeta('reference-type-events/component-docs.vue');

		assert.deepStrictEqual(members(meta, meta.events), {
			save: {
				description: 'Fired on save.',
				tags: [{ name: 'since', text: 'v1.0.0' }],
				type: { parameters: {}, returns: 'void' },
			},
		});
	});

	// `$emit` is computed by Vue, so the documentation comes from what the component declares its events by
	test('reference-type-events w/ documentation of each form of declaration', async () => {
		const docs = async (form: string) =>
			(await getMeta(`reference-type-events/component-docs-${form}.vue`)).events
				.map(event => [event.name, event.description, ...event.tags.map(tag => `@${tag.name} ${tag.text}`)])
				.sort();
		const signatures = [
			['blur', 'Fired by every field.'],
			['change', 'Fired on a change.', '@deprecated use `input`'],
			['undocumented', ''],
			['update', 'Fired on a change.', '@deprecated use `input`'],
		];

		// Vue computes one signature of the two of `input`
		assert.deepStrictEqual(
			await docs('signatures'),
			[...signatures, ['input', 'Fired on input.\nFired on input of a number.'], ['update:modelValue', '']].sort(),
		);
		assert.deepStrictEqual(
			await docs('generic'),
			[...signatures, ['input', 'Fired on input.'], ['input', 'Fired on input of a number.']].sort(),
		);
		assert.deepStrictEqual(await docs('properties'), [['close', 'Fired on close.'], ['save', 'Fired on save.']]);
		assert.deepStrictEqual(await docs('runtime'), [
			['close', 'Fired on close.'],
			['save', 'Fired on save.', '@since v1.0.0'],
		]);
		assert.deepStrictEqual(await docs('names'), [['length', ''], ['save', '']]);
		assert.deepStrictEqual(await docs('options'), [['save', 'Fired on save.']]);
		// the options of the `<script>` beside `<script setup>`, which the code does not show
		for (const form of ['spread', 'spread-generic']) {
			assert.deepStrictEqual(await docs(form), [['save', 'Fired on save.']]);
			assert.strictEqual((await getMeta(`reference-type-events/component-docs-${form}.vue`)).name, 'SpreadOptions');
		}
		assert.deepStrictEqual(await docs('vapor'), [['save', 'Fired on save.']]);
		// fails when Vue declares the `emits` option or `TypeEmitsToOptions` otherwise
		assert.deepStrictEqual(await docs('library'), [['save', 'Fired on save.']]);
	});

	// the signatures that Vue computes are declared in Vue
	test('the declarations of an event lead to what declares it', async () => {
		const file = 'reference-type-events/documented-events.ts';
		const signatures = await getMeta('reference-type-events/component-docs-signatures.vue');
		assert.deepStrictEqual(declarations(signatures.events), {
			blur: [`${file}: (e: 'blur'): void;`],
			change: [`${file}: (e: 'change' | 'update', value: string): void;`],
			input: [`${file}: (e: 'input', value: string): void;`, `${file}: (e: 'input', value: number): void;`],
			undocumented: [`${file}: (e: 'undocumented'): void;`],
			update: [`${file}: (e: 'change' | 'update', value: string): void;`],
			// the default model has no name in the source
			'update:modelValue': [],
		});

		// a `defineModel` beside `defineEmits`
		const model = await getMeta('vapor/component.vue');
		assert.deepStrictEqual(declarations(model.events), {
			ping: ['vapor/component.vue: ping: [n: number]'],
			'update:val': [`vapor/component.vue: 'val'`],
		});

		const library = await getMeta('reference-type-events/component-docs-library.vue');
		assert.deepStrictEqual(declarations(library.events), {
			save: [`reference-type-events/library.d.ts: (e: 'save', id: number): void;`],
		});
	});

	test('the documentation of an event reads as that of a prop', async () => {
		const meta = await getMeta('reference-type-events/component-docs-format.vue');
		const { description, tags } = props(meta).save!;

		assert.ok(description && tags.length);
		assert.partialDeepStrictEqual(members(meta, meta.events).save, { description, tags });
	});

	test('reference-type-events w/ tuple syntax', async () => {
		const meta = await getMeta('reference-type-exposed/component.vue');

		assert.deepStrictEqual(members(meta, meta.events), {
			click: {
				description: '',
				tags: [],
				type: { parameters: { event: '<external Event @ lib.dom.d.ts>' }, returns: 'void' },
			},
		});
	});

	test('reference-type-events w/ rest parameters', async () => {
		const meta = await getMeta('js-component/component-options.vue');
		const change = meta.types[meta.events[0]!.type]!;

		assert.strictEqual(change.text, '(...args: any[]) => void');
		assert.deepStrictEqual(print(meta, meta.events[0]!.type), {
			parameters: { '...args': { array: 'any' } },
			returns: 'void',
		});
	});

	test('generic withDefaults and defineModel defaults', async () => {
		const meta = await getMeta('generic/component-defaults.vue');

		assert.partialDeepStrictEqual(props(meta).foo, { required: false, default: '1' });
		assert.ok(!('default' in props(meta).bar!));
		// not called: Vue gives a function prop its default as it is
		assert.partialDeepStrictEqual(props(meta).baz, { required: false, default: '() => () => 2' });
		assert.partialDeepStrictEqual(props(meta).modelValue, { required: false, default: '3' });
	});

	test('generic destructure and defineModel defaults', async () => {
		const meta = await getMeta('generic/component-destructure.vue');

		assert.partialDeepStrictEqual(props(meta).foo, { required: false, default: '1' });
		assert.ok(!('default' in props(meta).bar!));
		assert.partialDeepStrictEqual(props(meta).title, { required: false, default: `'x'` });
	});

	test('defaults of quoted prop names of generic components', async () => {
		assert.partialDeepStrictEqual(props(await getMeta('generic/component-destructure.vue'))['foo-bar'], {
			default: '[2]',
		});
	});

	/** Whether each declared prop is required, and its default. */
	const defaults = (meta: ComponentMeta) =>
		Object.fromEntries(declaredProps(meta).map(prop => [prop.name, [prop.required, prop.default]]));

	test('forms of the defaults of generic components', async () => {
		assert.deepStrictEqual(defaults(await getMeta('generic/component-default-forms.vue')), {
			plain: [false, undefined],
			list: [false, '[]'],
			'foo-bar': [false, '[2]'],
			size: [false, 'size'],
			method: [false, 'method() {\n\t\t\treturn () => 1;\n\t\t}'],
			required: [true, undefined],
			names: [false, '[]'],
			kind: [false, undefined],
		});
		assert.deepStrictEqual(defaults(await getMeta('generic/component-destructure-alias.vue')), {
			count: [false, '1'],
			list: [false, '[]'],
			size: [false, 'size'],
			bar: [false, undefined],
		});
		assert.deepStrictEqual(defaults(await getMeta('generic/component-runtime-props.vue')), {
			foo: [false, '1'],
			bar: [true, undefined],
		});
	});

	test('defaults of a component with `<script>` and `<script setup>`', async () => {
		assert.deepStrictEqual(defaults(await getMeta('reference-type-props/component-default-script.vue')), {
			foo: [false, '1'],
			bar: [false, undefined],
			modelValue: [false, '3'],
		});
	});

	test('defaults of quoted prop names', async () => {
		assert.partialDeepStrictEqual(
			props(await getMeta('reference-type-props/component-quoted-default.vue'))['foo-bar'],
			{
				default: '1',
			},
		);
		const destructured = props(await getMeta('reference-type-props/component-destructure-quoted.vue'));
		assert.partialDeepStrictEqual(destructured.foo, { default: '1' });
		assert.partialDeepStrictEqual(destructured['foo-bar'], { default: '[2]' });
	});

	test('options of props and models whose key is quoted', async () => {
		assert.deepStrictEqual(defaults(await getMeta('reference-type-model/component-quoted-options.vue')), {
			single: [false, `'a'`],
			double: [false, `'b'`],
			computed: [false, `'c'`],
			method: [false, `['d']`],
			required: [true, undefined],
		});
		assert.deepStrictEqual(defaults(await getMeta('reference-type-props/component-quoted-options.vue')), {
			single: [false, `'a'`],
			computed: [false, `'b'`],
			method: [false, `['c']`],
			required: [true, undefined],
		});
		assert.deepStrictEqual(defaults(await getMeta('options-api/component-quoted-default.ts')), {
			label: [false, `'a'`],
		});
	});

	test('defaults written as shorthands', async () => {
		assert.deepStrictEqual(defaults(await getMeta('reference-type-props/component-shorthand-default.vue')), {
			label: [false, 'label'],
			count: [false, 'count'],
			items: [false, 'items'],
			__typename: [false, '__typename'],
			___triple: [false, '___triple'],
		});
		assert.deepStrictEqual(defaults(await getMeta('reference-type-props/component-shorthand-default-wrapped.vue')), {
			label: [false, 'label'],
			explicit: [false, 'label'],
			method: [false, '[1]'],
			arrow: [false, '[2]'],
			'foo-bar': [false, '3'],
		});
	});

	test('reference-type-events w/ generic', async () => {
		const meta = await getMeta('generic/component.vue');

		assert.deepStrictEqual(members(meta, meta.events), {
			bar: { description: '', tags: [], type: { parameters: { data: 'number' }, returns: 'void' } },
			'update:title': { description: '', tags: [], type: { parameters: { value: 'string' }, returns: 'void' } },
		});
		assert.deepStrictEqual(props(meta), {
			foo: { required: true, description: '', tags: [], type: 'number' },
			title: { required: true, description: '', tags: [], type: 'string' },
		});
		assert.deepStrictEqual(declarations(meta.events), {
			bar: [`generic/component.vue: (e: 'bar', data: number): void`],
			'update:title': [`generic/component.vue: 'title'`],
		});
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			foo: ['generic/component.vue: foo: number'],
			title: [`generic/component.vue: 'title'`],
		});
	});

	test('reference-type-slots', async () => {
		const expected = {
			'no-bind': { description: '', tags: [], type: {} },
			default: { description: '', tags: [], type: { num: 'number' } },
			'named-slot': { description: '', tags: [], type: { str: 'string' } },
			vbind: { description: '', tags: [], type: { num: 'number', str: 'string' } },
		};
		// a component whose own code reads its slots has them in the type of its export, not in its options
		for (
			const file of [
				'component.vue',
				'component-no-script.vue',
				'component-options-reads-slots.vue',
				'component-options-setup-context.vue',
				'component-options-setup-context-js.vue',
			]
		) {
			const meta = await getMeta(`reference-type-slots/${file}`);
			assert.deepStrictEqual(members(meta, meta.slots), expected);
			// the names of the `<slot>` elements in the template
			assert.deepStrictEqual(declarations(meta.slots), {
				'no-bind': [`reference-type-slots/${file}: no-bind`],
				default: [`reference-type-slots/${file}: slot`],
				'named-slot': [`reference-type-slots/${file}: named-slot`],
				vbind: [`reference-type-slots/${file}: vbind`],
			});
		}
	});

	test('reference-type-slots of a component that reads its own slots keeps its props and events', async () => {
		const meta = await getMeta('reference-type-slots/component-options-reads-slots.vue');

		assert.deepStrictEqual(props(meta), {
			foo: { description: '', required: true, tags: [], type: 'string' },
		});
		assert.deepStrictEqual(meta.events.map(event => event.name), ['bar']);
	});

	test('reference-type-slots of a component whose setup takes the context keeps its options', async () => {
		for (const name of ['SetupContext', 'SetupContextJs']) {
			const file = name === 'SetupContext' ? 'component-options-setup-context' : 'component-options-setup-context-js';
			const meta = await getMeta(`reference-type-slots/${file}.vue`);

			assert.strictEqual(meta.name, name);
			assert.partialDeepStrictEqual(props(meta).foo, { required: false, default: `'bar'` });
		}
	});

	test('reference-type-slots w/ defineSlots', async () => {
		const meta = await getMeta('reference-type-slots/component-define-slots.vue');

		assert.deepStrictEqual(members(meta, meta.slots), {
			default: { description: 'Default slot', tags: [], type: { num: 'number' } },
			'named-slot': { description: '', tags: [], type: { str: 'string' } },
			vbind: {
				description: 'Slot with tags',
				tags: [{ name: 'deprecated', text: 'do not use' }],
				type: { num: 'number', str: 'string' },
			},
			// a slot without parameters has no props
			'no-bind': { description: '', tags: [], type: 'any' },
		});
		const mySlots = (text: string) => [`reference-type-slots/my-slots.ts: ${text}`];
		assert.deepStrictEqual(declarations(meta.slots), {
			default: mySlots('default: (props: { num: number }) => VNode[];'),
			'named-slot': mySlots(`'named-slot': (props: { str: string }) => VNode[];`),
			vbind: mySlots('vbind: (props: { num: number; str: string }) => VNode[];'),
			'no-bind': mySlots(`'no-bind': () => VNode[];`),
		});
	});

	// The expose parameter of a generic component is optional: under `strictNullChecks` its type is a union with
	// `undefined`, which has no call signature of its own.
	test('reference-type-exposed w/ generic', async () => {
		for (const fileName of ['component.vue', 'component-vapor.vue']) {
			const meta = await getMeta(`generic/${fileName}`);
			assert.deepStrictEqual(members(meta, meta.exposed), {
				baz: { description: '', tags: [], type: 'number' },
			}, fileName);
		}
	});

	test('reference-type-slots w/ generic', async () => {
		const meta = await getMeta('generic/component.vue');

		assert.deepStrictEqual(members(meta, meta.slots), {
			default: { description: '', tags: [], type: { foo: 'number' } },
		});
		assert.deepStrictEqual(declarations(meta.slots), {
			default: ['generic/component.vue: default?: (props: { foo: number }) => any'],
		});
	});

	test('generic type parameters', async () => {
		const meta = await getMeta('#4577/main.vue');

		assert.deepStrictEqual(props(meta), {
			nonGeneric: { required: true, description: '', tags: [], type: 'string' },
			rows: { required: true, description: '', tags: [], type: { array: 'Row' } },
		});
		assert.deepStrictEqual(members(meta, meta.slots), {
			default: { description: '', tags: [], type: { row: 'Row' } },
		});
	});

	test('reference-type-exposed', async () => {
		const meta = await getMeta('reference-type-exposed/component.vue');

		assert.deepStrictEqual(members(meta, meta.exposed), {
			counter: { description: 'a counter string', tags: [], type: 'string' },
			oldCounter: {
				description: 'an oldCounter string',
				tags: [{ name: 'deprecated', text: 'use counter instead' }],
				type: 'string',
			},
		});
		// props, events and slots are not exposed
		assert.deepStrictEqual(Object.keys(props(meta)), ['label']);
		assert.deepStrictEqual(meta.events.map(event => event.name), ['click']);
		assert.deepStrictEqual(meta.slots.map(slot => slot.name), ['default']);
		assert.deepStrictEqual(declarations(meta.exposed), {
			counter: ['reference-type-exposed/my-exposed.ts: counter: Ref<string>;'],
			oldCounter: ['reference-type-exposed/my-exposed.ts: oldCounter: Ref<string>;'],
		});
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			label: ['reference-type-exposed/component.vue: label: string'],
		});
		assert.deepStrictEqual(declarations(meta.events), {
			click: ['reference-type-exposed/component.vue: click: [event: Event]'],
		});
		assert.deepStrictEqual(declarations(meta.slots), {
			default: ['reference-type-exposed/component.vue: default: () => VNode[]'],
		});
	});

	test('options-api expose array', async () => {
		const meta = await getMeta('reference-type-exposed/component-options-api.vue');

		assert.deepStrictEqual(members(meta, meta.exposed), {
			reset: {
				description: 'Resets the counter to zero',
				tags: [],
				type: { parameters: {}, returns: 'void' },
			},
			increment: {
				description: 'Increments the counter by one',
				tags: [],
				type: { parameters: {}, returns: 'void' },
			},
		});
		const component = (text: string) => [`reference-type-exposed/component-options-api.vue: ${text}`];
		assert.deepStrictEqual(declarations(meta.exposed), {
			reset: component('reset() {\n      (this as any).counter = 0;\n    }'),
			increment: component('increment() {\n      (this as any).counter += 1;\n    }'),
		});
	});

	test('options-api methods without expose', async () => {
		const meta = await getMeta('reference-type-exposed/component-options-api-methods.vue');

		// global properties (`$translate` of the fixture's augmentation) and Vue's own instance members are not listed
		assert.deepStrictEqual(meta.exposed.map(({ name }) => name), ['counter', 'reset', 'add', 'log']);
		assert.deepStrictEqual(members(meta, meta.exposed.filter(({ name }) => name === 'reset')), {
			reset: {
				description: 'Resets the counter to zero',
				tags: [],
				type: { parameters: {}, returns: 'void' },
			},
		});
	});

	test('component with both props and events', async () => {
		const meta = await getMeta('#5546/main.vue');

		assert.deepStrictEqual(props(meta), {
			title: { required: true, description: '', tags: [], type: 'string' },
			// a prop that starts with `on` but is not an event
			onCompleted: { required: true, description: '', tags: [], type: { parameters: {}, returns: 'void' } },
		});
		assert.deepStrictEqual(members(meta, meta.events), {
			close: { description: '', tags: [], type: { parameters: {}, returns: 'void' } },
		});
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			title: ['#5546/main.vue: title: string;'],
			onCompleted: ['#5546/main.vue: onCompleted: () => void;'],
		});
		assert.deepStrictEqual(declarations(meta.events), { close: ['#5546/main.vue: close: []'] });
	});

	test('non-component', async () => {
		const meta = await getMeta('non-component/component.ts');

		assert.deepStrictEqual(meta, {
			name: undefined,
			description: undefined,
			tags: [],
			props: [],
			events: [],
			slots: [],
			exposed: [],
			types: [],
		});
	});

	test('ts-component', async () => {
		const expected = {
			foo: { required: true, description: 'string foo', tags: [], type: 'string' },
			bar: { required: false, description: 'optional number bar', tags: [], type: { union: ['undefined', 'number'] } },
		};
		for (const file of ['component.ts', 'component-tsx.tsx']) {
			const meta = await getMeta(`ts-component/${file}`);
			assert.deepStrictEqual(props(meta), expected);
			assert.deepStrictEqual(declarations(declaredProps(meta)), {
				foo: ['ts-component/PropDefinitions.ts: foo: string;'],
				bar: ['ts-component/PropDefinitions.ts: bar?: number;'],
			});
		}
	});

	test('ts-named-exports', async () => {
		const fileName = 'ts-named-export/component.ts';

		assert.deepStrictEqual(await checker.getExportNames(path.join(workspace, fileName)), ['Foo', 'Bar']);
		const foo = await getMeta(fileName, 'Foo');
		const bar = await getMeta(fileName, 'Bar');
		assert.deepStrictEqual(props(foo), {
			foo: { required: true, description: '', tags: [], type: 'string' },
		});
		assert.deepStrictEqual(props(bar), {
			bar: { required: false, description: '', tags: [], type: { union: ['undefined', 'number'] } },
		});
		assert.deepStrictEqual(declarations(declaredProps(foo)), { foo: ['ts-named-export/component.ts: foo: string'] });
		assert.deepStrictEqual(declarations(declaredProps(bar)), { bar: ['ts-named-export/component.ts: bar?: number'] });
	});

	test('exports without an initializer', async () => {
		const fileName = 're-export/index.ts';

		const foo = [];
		for (const exportName of await checker.getExportNames(path.join(workspace, fileName))) {
			const meta = await getMeta(fileName, exportName);
			const prop = meta.props.find(prop => prop.name === 'foo');
			foo.push([exportName, prop && print(meta, prop.type), prop?.default]);
		}
		const optionalBoolean = { union: ['undefined', 'false', 'true'] };
		assert.deepStrictEqual(foo, [
			['ReExported', optionalBoolean, 'false'],
			['Model', optionalBoolean, 'false'],
			['default', optionalBoolean, 'false'],
			['Declared', optionalBoolean, undefined],
			['Functional', optionalBoolean, undefined],
		]);
	});

	test('options-api', async () => {
		const meta = await getMeta('options-api/component.ts');
		const unknownArray = { union: ['undefined', { array: 'unknown' }] };

		assert.deepStrictEqual(members(meta, meta.events), {
			submit: {
				description: '',
				tags: [],
				type: { parameters: { arg0: { email: 'string', password: 'string' } }, returns: 'void' },
			},
		});
		const submit = meta.types[meta.events[0]!.type]!;
		const payload = submit.kind === 'function' ? meta.types[submit.parameters[0]!.type] : undefined;
		assert.deepStrictEqual(payload?.kind === 'object' && payload.properties.map(p => p.description), [
			'email of user',
			'password of same user',
		]);
		const complexDefault = props(meta).complexDefault?.default;
		assert.match(complexDefault ?? '', /^\(props: any\) => \{/);
		assert.deepStrictEqual(props(meta), {
			numberDefault: {
				required: false,
				default: '42',
				description: 'Default number',
				tags: [],
				type: { union: ['undefined', 'number'] },
			},
			objectDefault: {
				required: false,
				default: `{\n\t\t\t\tfoo: 'bar',\n\t\t\t}`,
				description: 'Default function Object',
				tags: [],
				type: { union: ['undefined', '<external Record<string, any> @ lib.es5.d.ts>'] },
			},
			objectMethodDefault: {
				required: false,
				default: `{\n\t\t\t\t\tfoo: 'bar',\n\t\t\t\t}`,
				description: 'Default method Object',
				tags: [],
				type: { union: ['undefined', '<external Record<string, any> @ lib.es5.d.ts>'] },
			},
			arrayDefault: {
				required: false,
				default: '[1, 2, 3]',
				description: 'Default function Array',
				tags: [],
				type: unknownArray,
			},
			complexDefault: {
				required: false,
				default: complexDefault,
				description: 'Default function more complex',
				tags: [],
				type: unknownArray,
			},
		});
		const component = (text: string) => [`options-api/component.ts: ${text}`];
		const complexDeclarations = declarations(declaredProps(meta)).complexDefault;
		assert.strictEqual(complexDeclarations?.length, 1);
		assert.match(complexDeclarations[0]!, /^options-api\/component\.ts: complexDefault: \{\n\t\t\ttype: Array,/);
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			numberDefault: component('numberDefault: {\n\t\t\ttype: Number,\n\t\t\tdefault: 42,\n\t\t}'),
			objectDefault: component(
				`objectDefault: {\n\t\t\ttype: Object,\n\t\t\tdefault: () => ({\n\t\t\t\tfoo: 'bar',\n\t\t\t}),\n\t\t}`,
			),
			objectMethodDefault: component(
				`objectMethodDefault: {\n\t\t\ttype: Object,\n\t\t\tdefault() {\n\t\t\t\treturn {\n\t\t\t\t\tfoo: 'bar',\n\t\t\t\t};\n\t\t\t},\n\t\t}`,
			),
			arrayDefault: component('arrayDefault: {\n\t\t\ttype: Array,\n\t\t\tdefault: () => [1, 2, 3],\n\t\t}'),
			complexDefault: complexDeclarations,
		});
		assert.deepStrictEqual(declarations(meta.events), {
			submit: component(
				`submit: ({ email, password }: SubmitPayload) => {\n\t\t\tif (email && password) {\n\t\t\t\treturn true;\n\t\t\t}\n\t\t\telse {\n\t\t\t\tconsole.warn('Invalid submit event payload!');\n\t\t\t\treturn false;\n\t\t\t}\n\t\t}`,
			),
		});
	});

	test('js-component (script setup)', async () => {
		const meta = await getMeta('js-component/component.vue');

		assert.deepStrictEqual(props(meta), {
			bar: { required: false, default: '1', description: '', tags: [], type: { union: ['undefined', 'number'] } },
			foo: { required: true, description: '', tags: [], type: 'string' },
		});
		assert.deepStrictEqual(members(meta, meta.slots), {
			header: { description: '', tags: [], type: { count: 'number' } },
		});
		assert.strictEqual(meta.description, undefined);
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			bar: ['js-component/component.vue: bar: {\n\t\ttype: Number,\n\t\tdefault: 1\n\t}'],
			foo: ['js-component/component.vue: foo: {\n\t\ttype: String,\n\t\trequired: true\n\t}'],
		});
		assert.deepStrictEqual(declarations(meta.slots), { header: ['js-component/component.vue: header'] });
	});

	test('js-component (options api)', async () => {
		const meta = await getMeta('js-component/component-options.vue');

		assert.deepStrictEqual(props(meta), {
			foo: { required: true, description: '', tags: [], type: 'string' },
		});
		assert.deepStrictEqual(meta.events.map(event => event.name), ['change', 'update']);
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			foo: ['js-component/component-options.vue: foo: {\n\t\t\ttype: String,\n\t\t\trequired: true\n\t\t}'],
		});
		assert.deepStrictEqual(declarations(meta.events), {
			change: ["js-component/component-options.vue: 'change'"],
			update: ["js-component/component-options.vue: 'update'"],
		});
	});

	test('component-name-description (vue)', async () => {
		const meta = await getMeta('component-name-description/component.vue');

		assert.strictEqual(meta.name, 'MyComponent');
		assert.strictEqual(meta.description, 'My awesome component description');
		assert.deepStrictEqual(meta.tags, [
			{ name: 'since', text: '1.2.0' },
			{ name: 'example', text: '<MyComponent title="Hello" />' },
		]);
		assert.partialDeepStrictEqual(props(meta).title, { required: true, description: 'The title prop' });
		assert.deepStrictEqual(declarations(declaredProps(meta)), {
			title: ['component-name-description/component.vue: title: {\n\t\t\ttype: String,\n\t\t\trequired: true,\n\t\t}'],
		});
	});

	test('component-name-description (ts)', async () => {
		const meta = await getMeta('component-name-description/component-ts.ts');

		assert.strictEqual(meta.name, 'TsComponent');
		assert.strictEqual(meta.description, 'TypeScript component with description');
		assert.deepStrictEqual(meta.tags, [{ name: 'deprecated', text: 'Use MyComponent instead' }]);
		assert.partialDeepStrictEqual(props(meta).message, { required: true, description: 'The message prop' });
	});

	test('component-name of the file that `<script src>` names', async () => {
		const meta = await getMeta('component-name-description/component-src.vue');

		assert.strictEqual(meta.name, 'TsComponent');
		assert.partialDeepStrictEqual(props(meta).message, { required: true, description: 'The message prop' });
	});

	test('component-name of defineComponent (vue)', async () => {
		const meta = await getMeta('component-name-description/component-define-component.vue');

		assert.strictEqual(meta.name, 'DefinedComponent');
	});

	test('component-name of JavaScript (vue)', async () => {
		const meta = await getMeta('component-name-description/component-js.vue');

		assert.strictEqual(meta.name, 'JsComponent');
		assert.strictEqual(meta.description, 'JavaScript component with description');
		// the `@type` tag that types the export of a JavaScript Vue file is not one of the component's tags
		assert.deepStrictEqual(meta.tags, [{ name: 'since', text: '1.2.0' }]);
	});

	test('component-name-description (tags only)', async () => {
		const meta = await getMeta('component-name-description/component-tags-only.ts');

		assert.strictEqual(meta.name, 'TagsOnlyComponent');
		assert.strictEqual(meta.description, undefined);
		assert.deepStrictEqual(meta.tags, [{ name: 'since', text: '2.0.0' }]);
	});

	test('component-name of script setup (vue)', async () => {
		const meta = await getMeta('component-name-description/component-script-setup.vue');

		assert.strictEqual(meta.name, undefined);
	});

	test('component-name of defineOptions, and of the `<script>` beside `<script setup>`', async () => {
		const name = async (file: string, exportName?: string) =>
			(await getMeta(`component-name-description/${file}.vue`, exportName)).name;

		assert.strictEqual(await name('component-define-options'), 'SetupComponent');
		assert.strictEqual(await name('component-script-and-generic-setup'), 'ScriptComponent');
		// of the two, `defineOptions` wins, as in the code that Vue compiles
		assert.strictEqual(await name('component-define-options-and-script'), 'SetupComponent');
		// other components of the file have their own name
		assert.strictEqual(await name('component-define-options-and-script', 'Named'), 'Named');
		assert.strictEqual(await name('component-define-options-and-script', 'Unnamed'), undefined);
		assert.strictEqual(await name('component-define-options-and-script', 'Quoted'), 'Quoted');
	});

	test('component-no-name (vue)', async () => {
		const meta = await getMeta('component-name-description/component-no-name.vue');

		assert.strictEqual(meta.name, undefined);
		assert.strictEqual(meta.description, undefined);
		assert.deepStrictEqual(meta.tags, []);
		assert.partialDeepStrictEqual(props(meta).value, { required: true, description: 'The value prop' });
	});

	test('global props', async () => {
		const meta = await getMeta('reference-type-props/component.vue');
		const global = Object.fromEntries(meta.props.filter(p => p.global).map(p => [p.name, p]));

		assert.strictEqual(global.key?.required, false);
		assert.strictEqual(print(meta, global.class!.type), 'unknown');
		assert.strictEqual(meta.types[global.style!.type]!.text, 'unknown');
		assert.deepStrictEqual(declarations(meta.props.filter(p => p.global)).class, [runtimeCore]);
	});

	test('vapor', async () => {
		const summarize = async (fileName: string) => {
			const meta = await getMeta(`vapor/${fileName}`);
			return {
				props: props(meta),
				globalProps: meta.props.filter(p => p.global).map(p => p.name),
				events: members(meta, [...meta.events].sort((a, b) => a.name.localeCompare(b.name))),
				slots: members(meta, meta.slots),
				exposed: members(meta, meta.exposed),
			};
		};
		const vapor = await summarize('component.vue');
		const vdom = await summarize('component-vdom.vue');

		// a Vapor component reads as its VDOM twin, but for the reserved props Vue gives each kind
		assert.deepStrictEqual(vapor, {
			...vdom,
			globalProps: ['key', 'ref', 'ref_for', 'ref_key', 'class', 'style'],
		});
		const member = (type: unknown, required?: boolean) => ({
			...required === undefined ? {} : { required },
			description: '',
			tags: [],
			type,
		});
		assert.deepStrictEqual(vdom, {
			props: {
				msg: member('string', true),
				count: member({ union: ['undefined', 'number'] }, false),
				val: member({ union: ['undefined', 'string'] }, false),
			},
			globalProps: [
				'key',
				'ref',
				'ref_for',
				'ref_key',
				'onVue:beforeMount',
				'onVue:mounted',
				'onVue:beforeUpdate',
				'onVue:updated',
				'onVue:beforeUnmount',
				'onVue:unmounted',
				'class',
				'style',
			],
			events: {
				ping: member({ parameters: { n: 'number' }, returns: 'void' }),
				'update:val': member({ parameters: { value: { union: ['undefined', 'string'] } }, returns: 'void' }),
			},
			slots: { default: member({ x: 'number' }), title: member({ y: 'string' }) },
			exposed: { focus: member({ parameters: {}, returns: 'void' }) },
		});
	});

	// Vue gives a prop of `type: Function` its default as it is, and calls the default of any other prop
	test('defaults of props that take a function', async () => {
		const defaults = async (file: string) =>
			Object.fromEntries(
				declaredProps(await getMeta(`function-defaults/${file}.vue`)).map(prop => [prop.name, prop.default]),
			);

		assert.deepStrictEqual(await defaults('options'), {
			fn: '() => 1',
			typed: '(a: string) => a.length',
			list: '[]',
			either: '[]',
		});
		const { modelModifiers: _, ...props } = await defaults('with-defaults');
		assert.deepStrictEqual(props, { fn: '() => 1', list: '[]', either: '[]', modelValue: '() => 1' });
		// the default of a destructure is the value
		assert.deepStrictEqual(await defaults('destructure'), { fn: '() => 1', 'foo-bar': '[]' });
	});

	test('prop names that start with underscores', async () => {
		const propsOf = async (fileName: string) =>
			(await getMeta(fileName)).props.filter(prop => !prop.global).map(prop => [prop.name, prop.default]);
		const expected = [['__typename', "'User'"], ['__id', '1'], ['___triple', '3'], ['_single', 'true']];

		assert.deepStrictEqual(await propsOf('leading-underscores/defaults.vue'), expected);
		assert.deepStrictEqual(await propsOf('leading-underscores/destructure.vue'), expected);
		assert.deepStrictEqual(await propsOf('leading-underscores/model.vue'), [['__value', "'ok'"]]);
		assert.deepStrictEqual(
			(await getMeta('leading-underscores/model.vue')).events.map(event => event.name),
			['update:__value'],
		);
	});
});

describe('types', async () => {
	const checker = await createChecker(path.join(workspace, 'tsconfig.json'));
	after(() => checker.close());

	test('a type is resolved once and shared by id', async () => {
		const meta = await checker.getComponentMeta(path.join(workspace, 'reference-type-props/component.vue'));
		const typeOf = (name: string) => meta.props.find(p => p.name === name)!.type;
		const nested = typeOf('nested');
		const array = meta.types[typeOf('array')]!;
		const arrayOptional = meta.types[typeOf('arrayOptional')]!;

		assert.strictEqual(array.kind === 'array' && array.element, nested);
		assert.strictEqual(arrayOptional.kind === 'union' && arrayOptional.types[1], typeOf('array'));
		const nestedOptional = meta.types[typeOf('nestedOptional')]!;
		assert.ok(nestedOptional.kind === 'union' && nestedOptional.types.includes(nested));
		assert.strictEqual(meta.types.filter(t => t.text === 'MyNestedProps').length, 1);
	});

	test('a recursive type refers to itself', async () => {
		const meta = await checker.getComponentMeta(path.join(workspace, 'reference-type-props/component.vue'));
		const id = meta.props.find(p => p.name === 'recursive')!.type;
		const type = meta.types[id]!;

		assert.strictEqual(type.kind === 'object' && type.properties[0]!.type, id);
	});

	test('results are plain data', async () => {
		const meta = await checker.getComponentMeta(path.join(workspace, 'reference-type-props/component.vue'));

		assert.strictEqual(meta.props.some(prop => prop.declarations.length), true);
		// a JSON round trip drops the properties whose value is undefined, which is all it may change
		assert.deepStrictEqual(JSON.parse(JSON.stringify(meta)), withoutUndefined(meta));
		// every id refers to an entry of the table
		const ids = JSON.stringify(meta).match(/"(?:type|element|returns)":\d+/g)!.map(m => Number(m.split(':')[1]));
		assert.strictEqual(ids.every(id => id >= 0 && id < meta.types.length), true);
	});

	test('the declaration of an external type', async () => {
		const meta = await checker.getComponentMeta(path.join(workspace, 'reference-type-model/component.vue'));
		const partial = meta.types.find(t => t.kind === 'external' && t.text.startsWith('Partial'));

		assert.strictEqual(partial?.kind, 'external');
		const { file, start, end } = (partial as { declaration: { file: string; start: number; end: number } })
			.declaration;
		assert.strictEqual(path.basename(file), 'lib.es5.d.ts');
		assert.match(fs.readFileSync(file, 'utf8').slice(start, end), /^type Partial<T> = \{/);
	});

	test('types declared in the project keep their structure', async () => {
		const meta = await checker.getComponentMeta(path.join(workspace, 'reference-type-props/component.vue'));

		for (const type of meta.types) {
			if (type.kind === 'external') {
				const relative = path.relative(workspace, type.declaration!.file);
				assert.strictEqual(relative.startsWith('..'), true);
			}
		}
	});
});

describe('project scope', async () => {
	const scopedChecker = await createChecker(path.join(workspace, 'tsconfig.scope.json'));
	after(() => scopedChecker.close());

	test('component outside the project', async () => {
		const outsidePath = path.join(workspace, 'reference-type-props/component.vue');
		await assert.rejects(scopedChecker.getExportNames(outsidePath));
		await assert.rejects(scopedChecker.getComponentMeta(outsidePath));
	});

	test('missing export', async () => {
		const componentPath = path.join(workspace, 'empty-component/component.vue');
		await assert.rejects(scopedChecker.getComponentMeta(componentPath, 'missing'));
	});

	test('reads the files from disk on every query', async () => {
		const consumerPath = path.join(workspace, 'empty-component/disk-consumer.vue');
		const depPath = path.join(workspace, 'empty-component/disk-dep.ts');
		const propNames = async () => (await scopedChecker.getComponentMeta(consumerPath)).props.map(prop => prop.name);
		try {
			fs.writeFileSync(depPath, `export interface DepProps { foo: string }\n`);
			fs.writeFileSync(
				consumerPath,
				`<script setup lang="ts">\nimport type { DepProps } from './disk-dep';\ndefineProps<DepProps>();\n</script>\n`,
			);
			assert.ok((await propNames()).includes('foo'));

			fs.writeFileSync(depPath, `export interface DepProps { bar: string }\n`);
			const names = await propNames();
			assert.ok(names.includes('bar'));
			assert.ok(!names.includes('foo'));

			fs.rmSync(consumerPath);
			await assert.rejects(scopedChecker.getComponentMeta(consumerPath));
		}
		finally {
			fs.rmSync(consumerPath, { force: true });
			fs.rmSync(depPath, { force: true });
		}
	});
});

describe('props of a union', async () => {
	const checker = await createChecker(path.join(workspace, 'tsconfig.scope.json'));
	after(() => checker.close());
	const componentPath = path.join(workspace, 'empty-component/union-props.vue');

	async function getProps(source: string) {
		try {
			fs.writeFileSync(componentPath, source);
			const meta = await checker.getComponentMeta(componentPath);
			assert.deepStrictEqual(meta.exposed, []);
			return declaredProps(meta).map(({ name, type, required, description, tags, default: _default }) => ({
				name,
				type: meta.types[type]!.text,
				required,
				...description && { description },
				...tags.length && { tags: tags.map(tag => tag.name) },
				..._default && { default: _default },
			}));
		}
		finally {
			fs.rmSync(componentPath, { force: true });
		}
	}

	// a prop that only some of the members have can be left out
	const props = `{ label?: string } & (
	| {
		kind: 'link';
		/** Where the link goes */
		href: string;
		/**
		 * In pixels
		 * @deprecated
		 */
		size: number;
	}
	| {
		kind: 'button';
		/** As a name */
		size: string;
		submit?: boolean;
		run: (value: number) => void;
	}
	| { kind: 'text' }
)`;
	const expected = [
		{ name: 'label', type: 'string | undefined', required: false },
		{ name: 'kind', type: '"button" | "link" | "text"', required: true },
		{ name: 'href', type: 'string | undefined', required: false, description: 'Where the link goes' },
		{
			name: 'size',
			type: 'number | string | undefined',
			required: false,
			description: 'In pixels\nAs a name',
			tags: ['deprecated'],
		},
		{ name: 'submit', type: 'boolean | undefined', required: false },
		{ name: 'run', type: '((value: number) => void) | undefined', required: false },
	];

	test('defineProps', async () => {
		assert.deepStrictEqual(await getProps(`<script setup lang="ts">defineProps<${props}>();</script>`), expected);
	});

	test('generic component', async () => {
		assert.deepStrictEqual(
			await getProps(`<script setup lang="ts" generic="T">defineProps<{ value: T } & ${props}>();</script>`),
			[{ name: 'value', type: 'T', required: true }, ...expected],
		);
	});

	test('functional component', async () => {
		assert.deepStrictEqual(
			await getProps(`<script lang="ts">export default (props: ${props}) => props.kind;</script>`),
			expected,
		);
	});

	test('several members with the same declaration', async () => {
		assert.deepStrictEqual(
			await getProps(`<script setup lang="ts">
interface Base {
	/** Of both */
	base: string;
}
defineProps<(Base & { kind: 1 }) | (Base & { kind: 2 }) | { kind: 3 }>();
</script>`),
			[
				{ name: 'kind', type: '1 | 2 | 3', required: true },
				{ name: 'base', type: 'string | undefined', required: false, description: 'Of both' },
			],
		);
	});

	test('defaults', async () => {
		const source = `defineProps<{ kind: 'link'; href?: string } | { kind: 'button'; submit?: boolean }>()`;
		const expected = [
			{ name: 'kind', type: '"button" | "link"', required: true },
			{ name: 'href', type: 'string | undefined', required: false, default: `'/'` },
			{ name: 'submit', type: 'boolean | undefined', required: false },
		];
		assert.deepStrictEqual(
			await getProps(`<script setup lang="ts">withDefaults(${source}, { href: '/' });</script>`),
			expected,
		);
		assert.deepStrictEqual(
			await getProps(`<script setup lang="ts">const { href = '/' } = ${source};</script>`),
			expected,
		);
	});
});

describe('checker', () => {
	const tsconfig = path.join(workspace, 'tsconfig.json');
	const propsPath = path.join(workspace, 'reference-type-props/component.vue');
	const eventsPath = path.join(workspace, 'reference-type-events/component.vue');

	test('await using', async () => {
		await using checker = await createChecker(tsconfig);
		assert.deepStrictEqual(await checker.getExportNames(propsPath), ['default']);
	});

	test('getComponentMetas', async () => {
		await using checker = await createChecker(tsconfig);
		assert.deepStrictEqual(await checker.getComponentMetas([propsPath, eventsPath]), [
			await checker.getComponentMeta(propsPath),
			await checker.getComponentMeta(eventsPath),
		]);
	});
});

describe('project', async () => {
	const tsconfig = path.join(workspace, 'tsconfig.json').replace(/\\/g, '/');
	const eventsPath = path.join(workspace, 'reference-type-events/component.vue');
	const ts = { ...await import('typescript/ast'), ...await import('typescript/async') };

	test('getComponentMeta / getExportNames / getComponentMetaOfType', async () => {
		await using checker = await createChecker(tsconfig);
		const api = new ts.API({ cwd: workspace, runExternalCode: true });
		const snapshot = await api.createSnapshot({ openProjects: [tsconfig] });
		try {
			const project = snapshot.getConfiguredProject(tsconfig)!;
			assert.deepStrictEqual(await getExportNames(project, eventsPath), ['default']);

			const meta = await getComponentMeta(ts, project, eventsPath);
			assert.deepStrictEqual(meta, await checker.getComponentMeta(eventsPath));
			assert.ok(meta.events.length > 0);

			// a component known only by its type has no declaration to read the name, description and defaults from
			const moduleSymbol = await project.checker.getSymbolOfSourceFile(eventsPath.replace(/\\/g, '/'));
			const defaultExport = await project.checker.getMemberInModuleExports(moduleSymbol!, 'default');
			const type = await project.checker.getTypeOfSymbol(defaultExport!);
			assert.deepStrictEqual(await getComponentMetaOfType(ts, project, type, undefined), {
				...meta,
				name: undefined,
				description: undefined,
			});
		}
		finally {
			await snapshot.dispose();
			await api.close();
		}
	});
});

test('a shorthand default that spans more than its name, which is not valid in an object, gives no value', async () => {
	const ast = await import('typescript/ast');
	const { API } = await import('typescript/sync');
	const api = new API();
	try {
		const { sourceFile } = api.createSourceFile(
			'/defaults.ts',
			`({ valid, initialized = 'fallback', optional?, definite!, readonly modifier });`,
		);
		const [statement] = sourceFile.statements;
		assert.ok(statement && ast.isExpressionStatement(statement) && ast.isParenthesizedExpression(statement.expression));
		const object = statement.expression.expression;
		assert.ok(ast.isObjectLiteralExpression(object));
		assert.deepStrictEqual(
			object.properties.map(member => resolveDefaultOptionExpression(ast, member, false)?.getText()),
			['valid', undefined, undefined, undefined, undefined],
		);
	}
	finally {
		api.close();
	}
});

// what vitest's `toEqual` ignored: properties whose value is undefined
function withoutUndefined(value: unknown): unknown {
	if (Array.isArray(value)) {
		return value.map(withoutUndefined);
	}
	if (value && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value).filter(([, v]) => v !== undefined).map(([key, v]) => [key, withoutUndefined(v)]),
		);
	}
	return value;
}

test('a component whose attributes fall through to its root', async () => {
	const fixture = path.resolve(import.meta.dirname, '../../../test-workspace/tsc/fallthroughAttributes_readers');
	const checker = await createChecker(path.join(fixture, 'tsconfig.json'));
	try {
		const meta = await checker.getComponentMeta(path.join(fixture, 'button.vue'));
		// the prop it declares, not the attributes and listeners of the `<button>` it renders
		assert.deepStrictEqual(declaredProps(meta).map(prop => prop.name), ['label']);
	}
	finally {
		checker.close();
	}
});

test('defaults that a codegen plugin gives', async () => {
	const fixture = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta-plugin');
	await using checker = await createChecker(path.join(fixture, 'tsconfig.json'));
	for (const name of ['component.vue', 'generic.vue']) {
		const meta = await checker.getComponentMeta(path.join(fixture, name));
		assert.deepStrictEqual(Object.fromEntries(declaredProps(meta).map(prop => [prop.name, prop.default])), {
			foo: '2',
			bar: undefined,
			contributed: '1',
		});
	}
});
