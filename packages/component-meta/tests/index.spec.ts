import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { dedent } from '../../../tests/dedent.ts';
import {
	type ComponentMetaChecker,
	createChecker,
	createCheckerByJson,
	type MetaCheckerOptions,
	TypeMeta,
} from '../index.js';

const worker = (checker: ComponentMetaChecker, withTsconfig: boolean) =>
	describe(`vue-component-meta ${withTsconfig ? 'w/ tsconfig' : 'w/o tsconfig'}`, () => {
		test('empty-component', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/empty-component/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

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
			assert.deepStrictEqual(meta.props.filter(prop => !prop.global), []);
		});

		test('reference-type-model', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-model/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const modelValue = meta.props.find(prop => prop.name === 'modelValue');
			const onUpdateModelValue = meta.events.find(event => event.name === 'update:modelValue');

			assert.deepStrictEqual(markFunctions(modelValue), {
				declarations: [],
				default: undefined,
				description: 'required number modelValue',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'modelValue',
				rawType: undefined,
				required: true,
				schema: 'number',
				tags: [],
				type: 'number',
			});
			assert.notStrictEqual(onUpdateModelValue, undefined);

			const foo = meta.props.find(prop => prop.name === 'foo');
			const onUpdateFoo = meta.events.find(event => event.name === 'update:foo');

			assert.deepStrictEqual(markFunctions(foo), {
				declarations: [],
				default: 'false',
				description: 'optional boolean foo with default false',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'foo',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'false',
						'true',
					],
					type: 'boolean | undefined',
				},
				tags: [],
				type: 'boolean | undefined',
			});
			assert.notStrictEqual(onUpdateFoo, undefined);

			const bar = meta.props.find(prop => prop.name === 'bar');
			const barModifiers = meta.props.find(prop => prop.name === 'barModifiers');
			const onUpdateBaz = meta.events.find(event => event.name === 'update:bar');

			assert.deepStrictEqual(markFunctions(bar), {
				declarations: [],
				default: undefined,
				description: 'optional string bar with lazy and trim modifiers',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'bar',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});
			if (withTsconfig) {
				assert.deepStrictEqual(markFunctions(barModifiers), {
					declarations: [],
					default: undefined,
					description: '',
					getDeclarations: '[Function]',
					getTypeObject: '[Function]',
					global: false,
					name: 'barModifiers',
					rawType: undefined,
					required: false,
					schema: {
						kind: 'enum',
						schema: [
							'undefined',
							'Partial<Record<"lazy" | "number" | "trim", true>>',
						],
						type: 'Partial<Record<"lazy" | "number" | "trim", true>> | undefined',
					},
					tags: [],
					type: 'Partial<Record<"lazy" | "number" | "trim", true>> | undefined',
				});
			}
			else {
				assert.deepStrictEqual(markFunctions(barModifiers), {
					declarations: [],
					default: undefined,
					description: '',
					getDeclarations: '[Function]',
					getTypeObject: '[Function]',
					global: false,
					name: 'barModifiers',
					rawType: undefined,
					required: false,
					schema: {
						kind: 'enum',
						schema: [
							'undefined',
							'Partial<Record<"number" | "trim" | "lazy", true>>',
						],
						type: 'Partial<Record<"number" | "trim" | "lazy", true>> | undefined',
					},
					tags: [],
					type: 'Partial<Record<"number" | "trim" | "lazy", true>> | undefined',
				});
			}
			assert.notStrictEqual(onUpdateBaz, undefined);
		});

		test('reference-type-props', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-props/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const foo = meta.props.find(prop => prop.name === 'foo');
			assert.deepStrictEqual(markFunctions(foo), {
				declarations: [],
				default: undefined,
				description: 'string foo',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'foo',
				rawType: undefined,
				required: true,
				schema: 'string',
				tags: [
					{
						name: 'default',
						text: '"rounded"',
					},
					{
						name: 'since',
						text: 'v1.0.0',
					},
					{
						name: 'see',
						text: 'https://vuejs.org/',
					},
					{
						name: 'example',
						text: dedent`
							\`\`\`vue
							<template>
							  <component foo="straight" />
							</template>
							\`\`\`
						`,
					},
				],
				type: 'string',
			});

			const bar = meta.props.find(prop => prop.name === 'bar');
			assert.deepStrictEqual(markFunctions(bar), {
				declarations: [],
				default: '1',
				description: 'optional number bar',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'bar',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'number',
					],
					type: 'number | undefined',
				},
				tags: [],
				type: 'number | undefined',
			});

			const baz = meta.props.find(prop => prop.name === 'baz');
			assert.deepStrictEqual(markFunctions(baz), {
				declarations: [],
				default: '["foo", "bar"]',
				description: 'string array baz',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'baz',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						{
							kind: 'array',
							schema: [
								'string',
							],
							type: 'string[]',
						},
					],
					type: 'string[] | undefined',
				},
				tags: [],
				type: 'string[] | undefined',
			});

			const union = meta.props.find(prop => prop.name === 'union');
			assert.deepStrictEqual(markFunctions(union), {
				declarations: [],
				default: undefined,
				description: 'required union type',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'union',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'enum',
					schema: [
						'string',
						'number',
					],
					type: 'string | number',
				},
				tags: [],
				type: 'string | number',
			});

			const unionOptional = meta.props.find(prop => prop.name === 'unionOptional');
			assert.deepStrictEqual(markFunctions(unionOptional), {
				declarations: [],
				default: undefined,
				description: 'optional union type',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'unionOptional',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
						'number',
					],
					type: 'string | number | undefined',
				},
				tags: [],
				type: 'string | number | undefined',
			});

			const nested = meta.props.find(prop => prop.name === 'nested');
			assert.deepStrictEqual(markFunctions(nested), {
				declarations: [],
				default: undefined,
				description: 'required nested object',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'nested',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'object',
					schema: {
						nestedProp: {
							declarations: [],
							default: undefined,
							description: 'nested prop documentation',
							getDeclarations: '[Function]',
							getTypeObject: '[Function]',
							global: false,
							name: 'nestedProp',
							rawType: undefined,
							required: true,
							schema: 'string',
							tags: [],
							type: 'string',
						},
					},
					type: 'MyNestedProps',
				},
				tags: [],
				type: 'MyNestedProps',
			});

			const nestedIntersection = meta.props.find(prop => prop.name === 'nestedIntersection');
			assert.deepStrictEqual(markFunctions(nestedIntersection), {
				declarations: [],
				default: undefined,
				description: 'required nested object with intersection',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'nestedIntersection',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'object',
					schema: {
						additionalProp: {
							declarations: [],
							default: undefined,
							description: 'required additional property',
							getDeclarations: '[Function]',
							getTypeObject: '[Function]',
							global: false,
							name: 'additionalProp',
							rawType: undefined,
							required: true,
							schema: 'string',
							tags: [],
							type: 'string',
						},
						nestedProp: {
							declarations: [],
							default: undefined,
							description: 'nested prop documentation',
							getDeclarations: '[Function]',
							getTypeObject: '[Function]',
							global: false,
							name: 'nestedProp',
							rawType: undefined,
							required: true,
							schema: 'string',
							tags: [],
							type: 'string',
						},
					},
					type: 'MyNestedProps & { additionalProp: string; }',
				},
				tags: [],
				type: 'MyNestedProps & { additionalProp: string; }',
			});

			const nestedOptional = meta.props.find(prop => prop.name === 'nestedOptional');
			if (withTsconfig) {
				assert.deepStrictEqual(markFunctions(nestedOptional), {
					declarations: [],
					default: undefined,
					description: 'optional nested object',
					getDeclarations: '[Function]',
					getTypeObject: '[Function]',
					global: false,
					name: 'nestedOptional',
					rawType: undefined,
					required: false,
					schema: {
						kind: 'enum',
						schema: [
							'undefined',
							'MyIgnoredNestedProps',
							{
								kind: 'object',
								schema: {
									nestedProp: {
										declarations: [],
										default: undefined,
										description: 'nested prop documentation',
										getDeclarations: '[Function]',
										getTypeObject: '[Function]',
										global: false,
										name: 'nestedProp',
										rawType: undefined,
										required: true,
										schema: 'string',
										tags: [],
										type: 'string',
									},
								},
								type: 'MyNestedProps',
							},
						],
						type: 'MyIgnoredNestedProps | MyNestedProps | undefined',
					},
					tags: [],
					type: 'MyIgnoredNestedProps | MyNestedProps | undefined',
				});
			}
			else {
				assert.deepStrictEqual(markFunctions(nestedOptional), {
					declarations: [],
					default: undefined,
					description: 'optional nested object',
					getDeclarations: '[Function]',
					getTypeObject: '[Function]',
					global: false,
					name: 'nestedOptional',
					rawType: undefined,
					required: false,
					schema: {
						kind: 'enum',
						schema: [
							'undefined',
							{
								kind: 'object',
								schema: {
									nestedProp: {
										declarations: [],
										default: undefined,
										description: 'nested prop documentation',
										getDeclarations: '[Function]',
										getTypeObject: '[Function]',
										global: false,
										name: 'nestedProp',
										rawType: undefined,
										required: true,
										schema: 'string',
										tags: [],
										type: 'string',
									},
								},
								type: 'MyNestedProps',
							},
							'MyIgnoredNestedProps',
						],
						type: 'MyNestedProps | MyIgnoredNestedProps | undefined',
					},
					tags: [],
					type: 'MyNestedProps | MyIgnoredNestedProps | undefined',
				});
			}

			const array = meta.props.find(prop => prop.name === 'array');
			assert.deepStrictEqual(markFunctions(array), {
				declarations: [],
				default: undefined,
				description: 'required array object',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'array',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'array',
					schema: [
						{
							kind: 'object',
							schema: {
								nestedProp: {
									declarations: [],
									default: undefined,
									description: 'nested prop documentation',
									getDeclarations: '[Function]',
									getTypeObject: '[Function]',
									global: false,
									name: 'nestedProp',
									rawType: undefined,
									required: true,
									schema: 'string',
									tags: [],
									type: 'string',
								},
							},
							type: 'MyNestedProps',
						},
					],
					type: 'MyNestedProps[]',
				},
				tags: [],
				type: 'MyNestedProps[]',
			});

			const arrayOptional = meta.props.find(prop => prop.name === 'arrayOptional');
			assert.deepStrictEqual(markFunctions(arrayOptional), {
				declarations: [],
				default: undefined,
				description: 'optional array object',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'arrayOptional',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						{
							kind: 'array',
							schema: [
								{
									kind: 'object',
									schema: {
										nestedProp: {
											declarations: [],
											default: undefined,
											description: 'nested prop documentation',
											getDeclarations: '[Function]',
											getTypeObject: '[Function]',
											global: false,
											name: 'nestedProp',
											rawType: undefined,
											required: true,
											schema: 'string',
											tags: [],
											type: 'string',
										},
									},
									type: 'MyNestedProps',
								},
							],
							type: 'MyNestedProps[]',
						},
					],
					type: 'MyNestedProps[] | undefined',
				},
				tags: [],
				type: 'MyNestedProps[] | undefined',
			});

			const enumValue = meta.props.find(prop => prop.name === 'enumValue');
			assert.deepStrictEqual(markFunctions(enumValue), {
				declarations: [],
				default: undefined,
				description: 'enum value',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'enumValue',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'enum',
					schema: [
						{
							kind: 'literal',
							type: 'MyEnum.Small',
							value: '0',
						},
						{
							kind: 'literal',
							type: 'MyEnum.Medium',
							value: '1',
						},
						{
							kind: 'literal',
							type: 'MyEnum.Large',
							value: '2',
						},
					],
					type: 'MyEnum',
				},
				tags: [],
				type: 'MyEnum',
			});

			const stringEnumValue = meta.props.find(prop => prop.name === 'stringEnumValue');
			assert.deepStrictEqual(markFunctions(stringEnumValue), {
				declarations: [],
				default: undefined,
				description: 'string enum value',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'stringEnumValue',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'enum',
					schema: [
						{
							kind: 'literal',
							type: 'MyStringEnum.Small',
							value: '"small"',
						},
						{
							kind: 'literal',
							type: 'MyStringEnum.Medium',
							value: '"medium"',
						},
						{
							kind: 'literal',
							type: 'MyStringEnum.Large',
							value: '"large"',
						},
					],
					type: 'MyStringEnum',
				},
				tags: [],
				type: 'MyStringEnum',
			});

			const namespaceType = meta.props.find(prop => prop.name === 'namespaceType');
			assert.deepStrictEqual(markFunctions(namespaceType), {
				declarations: [],
				default: undefined,
				description: 'namespace type',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'namespaceType',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'object',
					schema: {},
					type: 'MyNamespace.MyType',
				},
				tags: [],
				type: 'MyNamespace.MyType',
			});

			const literalFromContext = meta.props.find(prop => prop.name === 'literalFromContext');
			if (withTsconfig) {
				assert.deepStrictEqual(markFunctions(literalFromContext), {
					declarations: [],
					default: undefined,
					description: 'literal type alias that require context',
					getDeclarations: '[Function]',
					getTypeObject: '[Function]',
					global: false,
					name: 'literalFromContext',
					rawType: undefined,
					required: true,
					schema: {
						kind: 'enum',
						schema: [
							'"Addons"',
							'"Content"',
							'"Display"',
							'"Forms"',
							'"Interaction"',
							'"Uncategorized"',
						],
						type: '"Addons" | "Content" | "Display" | "Forms" | "Interaction" | "Uncategorized"',
					},
					tags: [],
					type: '"Addons" | "Content" | "Display" | "Forms" | "Interaction" | "Uncategorized"',
				});
			}
			else {
				assert.deepStrictEqual(markFunctions(literalFromContext), {
					declarations: [],
					default: undefined,
					description: 'literal type alias that require context',
					getDeclarations: '[Function]',
					getTypeObject: '[Function]',
					global: false,
					name: 'literalFromContext',
					rawType: undefined,
					required: true,
					schema: {
						kind: 'enum',
						schema: [
							'"Uncategorized"',
							'"Content"',
							'"Interaction"',
							'"Display"',
							'"Forms"',
							'"Addons"',
						],
						type: '"Uncategorized" | "Content" | "Interaction" | "Display" | "Forms" | "Addons"',
					},
					tags: [],
					type: '"Uncategorized" | "Content" | "Interaction" | "Display" | "Forms" | "Addons"',
				});
			}

			const inlined = meta.props.find(prop => prop.name === 'inlined');
			assert.deepStrictEqual(markFunctions(inlined), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'inlined',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'object',
					schema: {
						foo: {
							declarations: [],
							default: undefined,
							description: '',
							getDeclarations: '[Function]',
							getTypeObject: '[Function]',
							global: false,
							name: 'foo',
							rawType: undefined,
							required: true,
							schema: 'string',
							tags: [],
							type: 'string',
						},
					},
					type: '{ foo: string; }',
				},
				tags: [],
				type: '{ foo: string; }',
			});

			const recursive = meta.props.find(prop => prop.name === 'recursive');
			assert.deepStrictEqual(markFunctions(recursive), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'recursive',
				rawType: undefined,
				required: true,
				schema: {
					kind: 'object',
					schema: {
						recursive: {
							declarations: [],
							default: undefined,
							description: '',
							getDeclarations: '[Function]',
							getTypeObject: '[Function]',
							global: false,
							name: 'recursive',
							rawType: undefined,
							required: true,
							schema: 'MyNestedRecursiveProps',
							tags: [],
							type: 'MyNestedRecursiveProps',
						},
					},
					type: 'MyNestedRecursiveProps',
				},
				tags: [],
				type: 'MyNestedRecursiveProps',
			});
		});

		test('reference-type-props-destructured', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-destructure.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const text = meta.props.find(prop => prop.name === 'text');
			assert.deepStrictEqual(text?.default, '"foobar"');
		});

		test('reference-type-props-block-default', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-block-default.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.props.find(prop => prop.name === 'expression')?.default, '[1]');
			assert.deepStrictEqual(meta.props.find(prop => prop.name === 'returned')?.default, '[2]');
			assert.deepStrictEqual(
				meta.props.find(prop => prop.name === 'statements')?.default,
				'() => {\n    const value = [3];\n    return value;\n}',
			);
			assert.deepStrictEqual(meta.props.find(prop => prop.name === 'method')?.default, '[4]');
			assert.deepStrictEqual(meta.props.find(prop => prop.name === 'functionExpression')?.default, '[5]');
			assert.deepStrictEqual(meta.props.find(prop => prop.name === 'model')?.default, '[6]');
			assert.deepStrictEqual(meta.events.find(event => event.name === 'update:model')?.type, '[value: number[]]');
		});

		test('reference-type-props-quoted-default', () => {
			const getProps = (file: string) =>
				checker.getComponentMeta(path.resolve(import.meta.dirname, '../../../test-workspace/component-meta', file))
					.props;

			const destructured = getProps('reference-type-props/component-destructure-quoted.vue');
			assert.deepStrictEqual(destructured.find(prop => prop.name === 'foo')?.default, '1');
			assert.deepStrictEqual(destructured.find(prop => prop.name === 'foo-bar')?.default, '[2]');
			assert.deepStrictEqual(
				getProps('reference-type-props/component-quoted-default.vue').find(prop => prop.name === 'foo-bar')?.default,
				'1',
			);
		});

		test('reference-type-props-non-ascii-default', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-non-ascii.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const label = meta.props.find(prop => prop.name === 'label');
			assert.deepStrictEqual(label?.default, '"こんにちは"');
		});

		test('reference-type-props-js', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-js.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const foo = meta.props.find(prop => prop.name === 'foo');
			assert.deepStrictEqual(markFunctions(foo), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'foo',
				rawType: undefined,
				required: true,
				schema: 'string',
				tags: [],
				type: 'string',
			});

			const bar = meta.props.find(prop => prop.name === 'bar');
			assert.deepStrictEqual(markFunctions(bar), {
				declarations: [],
				default: "'BAR'",
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'bar',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const baz = meta.props.find(prop => prop.name === 'baz');
			assert.deepStrictEqual(markFunctions(baz), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'baz',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const xfoo = meta.props.find(prop => prop.name === 'xfoo');
			assert.deepStrictEqual(markFunctions(xfoo), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'xfoo',
				rawType: undefined,
				required: true,
				schema: 'string',
				tags: [],
				type: 'string',
			});

			const xbar = meta.props.find(prop => prop.name === 'xbar');
			assert.deepStrictEqual(markFunctions(xbar), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'xbar',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const xbaz = meta.props.find(prop => prop.name === 'xbaz');
			assert.deepStrictEqual(markFunctions(xbaz), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'xbaz',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});
		});

		test('reference-type-props-js-setup', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-js-setup.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const foo = meta.props.find(prop => prop.name === 'foo');
			assert.deepStrictEqual(markFunctions(foo), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'foo',
				rawType: undefined,
				required: true,
				schema: 'string',
				tags: [],
				type: 'string',
			});

			const bar = meta.props.find(prop => prop.name === 'bar');
			assert.deepStrictEqual(markFunctions(bar), {
				declarations: [],
				default: "'BAR'",
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'bar',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const baz = meta.props.find(prop => prop.name === 'baz');
			assert.deepStrictEqual(markFunctions(baz), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'baz',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const xfoo = meta.props.find(prop => prop.name === 'xfoo');
			assert.deepStrictEqual(markFunctions(xfoo), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'xfoo',
				rawType: undefined,
				required: true,
				schema: 'string',
				tags: [],
				type: 'string',
			});

			const xbar = meta.props.find(prop => prop.name === 'xbar');
			assert.deepStrictEqual(markFunctions(xbar), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'xbar',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const xbaz = meta.props.find(prop => prop.name === 'xbaz');
			assert.deepStrictEqual(markFunctions(xbaz), {
				declarations: [],
				default: undefined,
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'xbaz',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [],
				type: 'string | undefined',
			});

			const hello = meta.props.find(prop => prop.name === 'hello');
			assert.deepStrictEqual(markFunctions(hello), {
				declarations: [],
				default: "'Hello'",
				description: 'The hello property.',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'hello',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
					],
					type: 'string | undefined',
				},
				tags: [
					{
						name: 'since',
						text: 'v1.0.0',
					},
				],
				type: 'string | undefined',
			});

			const numberOrStringProp = meta.props.find(prop => prop.name === 'numberOrStringProp');
			assert.deepStrictEqual(markFunctions(numberOrStringProp), {
				declarations: [],
				default: '42',
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'numberOrStringProp',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'string',
						'number',
					],
					type: 'string | number | undefined',
				},
				tags: [],
				type: 'string | number | undefined',
			});

			const arrayProps = meta.props.find(prop => prop.name === 'arrayProps');
			assert.deepStrictEqual(markFunctions(arrayProps), {
				declarations: [],
				default: '[42, 43, 44]',
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'arrayProps',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						{
							kind: 'array',
							schema: [
								'unknown',
							],
							type: 'unknown[]',
						},
					],
					type: 'unknown[] | undefined',
				},
				tags: [],
				type: 'unknown[] | undefined',
			});
		});

		test('reference-type-events', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-events/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const onFoo = meta.events.find(event => event.name === 'foo');
			assert.deepStrictEqual(markFunctions(onFoo), {
				declarations: [],
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'foo',
				rawType: undefined,
				schema: [
					{
						kind: 'enum',
						schema: [
							'undefined',
							{
								kind: 'object',
								schema: {
									foo: {
										declarations: [],
										default: undefined,
										description: '',
										getDeclarations: '[Function]',
										getTypeObject: '[Function]',
										global: false,
										name: 'foo',
										rawType: undefined,
										required: true,
										schema: 'string',
										tags: [],
										type: 'string',
									},
								},
								type: '{ foo: string; }',
							},
						],
						type: '{ foo: string; } | undefined',
					},
				],
				signature: '(event: "foo", data?: { foo: string; } | undefined): void',
				tags: [],
				type: '[data?: { foo: string; } | undefined]',
			});

			const onBar = meta.events.find(event => event.name === 'bar');
			assert.deepStrictEqual(markFunctions(onBar), {
				declarations: [],
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'bar',
				rawType: undefined,
				schema: [
					{
						kind: 'object',
						schema: {
							arg1: {
								declarations: [],
								default: undefined,
								description: '',
								getDeclarations: '[Function]',
								getTypeObject: '[Function]',
								global: false,
								name: 'arg1',
								rawType: undefined,
								required: true,
								schema: 'number',
								tags: [],
								type: 'number',
							},
							arg2: {
								declarations: [],
								default: undefined,
								description: '',
								getDeclarations: '[Function]',
								getTypeObject: '[Function]',
								global: false,
								name: 'arg2',
								rawType: undefined,
								required: false,
								schema: 'any',
								tags: [],
								type: 'any',
							},
						},
						type: '{ arg1: number; arg2?: any; }',
					},
				],
				signature: '(event: "bar", value: { arg1: number; arg2?: any; }): void',
				tags: [],
				type: '[value: { arg1: number; arg2?: any; }]',
			});

			const onBaz = meta.events.find(event => event.name === 'baz');
			assert.deepStrictEqual(markFunctions(onBaz), {
				declarations: [],
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'baz',
				rawType: undefined,
				schema: [],
				signature: '(event: "baz"): void',
				tags: [],
				type: '[]',
			});
		});

		test('reference-type-events w/ generic', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/generic/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Function);

			const onBar = meta.events.find(event => event.name === 'bar');
			assert.deepStrictEqual(markFunctions(onBar), {
				declarations: [],
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'bar',
				rawType: undefined,
				schema: [
					'number',
				],
				signature: '(e: "bar", data: number): void',
				tags: [],
				type: '[number]',
			});
		});

		test('reference-type-slots', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-slots/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const a = meta.slots.find(slot =>
				slot.name === 'default'
				&& slot.type === '{ num: number; }'
			);
			const b = meta.slots.find(slot =>
				slot.name === 'named-slot'
				&& slot.type === '{ str: string; }'
			);
			const c = meta.slots.find(slot =>
				slot.name === 'vbind'
				&& slot.type === '{ num: number; str: string; }'
			);
			const d = meta.slots.find(slot => slot.name === 'no-bind');

			assert.notStrictEqual(a, undefined);
			assert.notStrictEqual(b, undefined);
			assert.notStrictEqual(c, undefined);
			assert.notStrictEqual(d, undefined);
		});

		test('reference-type-slots w/ defineSlots', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-slots/component-define-slots.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const a = meta.slots.find(slot =>
				slot.name === 'default'
				&& slot.type === '{ num: number; }'
			);
			const b = meta.slots.find(slot =>
				slot.name === 'named-slot'
				&& slot.type === '{ str: string; }'
			);
			const c = meta.slots.find(slot =>
				slot.name === 'vbind'
				&& slot.type === '{ num: number; str: string; }'
			);
			const d = meta.slots.find(slot => slot.name === 'no-bind');

			assert.notStrictEqual(a, undefined);
			assert.notStrictEqual(b, undefined);
			assert.notStrictEqual(c, undefined);
			assert.notStrictEqual(d, undefined);

			assert.deepStrictEqual({ description: c!.description, tags: c!.tags }, {
				description: 'Slot with tags',
				tags: [
					{
						name: 'deprecated',
						text: 'do not use',
					},
				],
			});
		});

		test('reference-type-slots w/ generic', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/generic/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Function);

			assert.notStrictEqual(
				meta.slots.find(slot =>
					slot.name === 'default'
					&& slot.type === '{ foo: number; }'
				),
				undefined,
			);
		});

		test('reference-type-exposed', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-exposed/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const counter = meta.exposed.find(exposed => exposed.name === 'counter');
			const oldCounter = meta.exposed.find(exposed => exposed.name === 'oldCounter');

			assert.deepStrictEqual(markFunctions(counter), {
				declarations: [],
				description: 'a counter string',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'counter',
				rawType: undefined,
				schema: 'string',
				tags: [],
				type: 'string',
			});
			assert.deepStrictEqual({ description: oldCounter!.description, tags: oldCounter!.tags }, {
				description: 'an oldCounter string',
				tags: [
					{
						name: 'deprecated',
						text: 'use counter instead',
					},
				],
			});
			assert.strictEqual(meta.exposed.find(({ name }) => ['label', 'click', 'default'].includes(name)), undefined);
			assert.notStrictEqual(meta.props.find(({ name }) => name === 'label'), undefined);
			assert.notStrictEqual(meta.events.find(({ name }) => name === 'click'), undefined);
			assert.notStrictEqual(meta.slots.find(({ name }) => name === 'default'), undefined);
		});

		test('options-api expose array', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-exposed/component-options-api.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);
			const exposedNames = meta.exposed.map(({ name }) => name);
			assert.ok(exposedNames.includes('increment') && exposedNames.includes('reset'));

			const reset = meta.exposed.find(exposed => exposed.name === 'reset');

			assert.deepStrictEqual(markFunctions(reset), {
				declarations: [],
				description: 'Resets the counter to zero',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'reset',
				rawType: undefined,
				schema: {
					kind: 'event',
					schema: undefined,
					type: '(): void',
				},
				tags: [],
				type: '() => void',
			});
		});

		test('options-api methods without expose', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/reference-type-exposed/component-options-api-methods.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);
			assert.deepStrictEqual(meta.exposed.map(({ name }) => name), ['counter', 'reset', 'add', 'log']);

			const reset = meta.exposed.find(exposed => exposed.name === 'reset');

			assert.strictEqual(reset?.description, 'Resets the counter to zero');
			assert.strictEqual(reset?.type, '() => void');
		});

		test('component with both props and events', () => {
			const componentPath = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta/#5546/main.vue');
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			// Nothing special about this prop
			assert.notStrictEqual(meta.props.find(prop => prop.name === 'title'), undefined);
			// Event
			assert.strictEqual(meta.props.find(prop => prop.name === 'onClose'), undefined);
			assert.notStrictEqual(meta.events.find(event => event.name === 'close'), undefined);
			// Prop that starts with `on`
			assert.notStrictEqual(meta.props.find(prop => prop.name === 'onCompleted'), undefined);
		});

		test('vapor', () => {
			const summarize = (fileName: string) => {
				const meta = checker.getComponentMeta(
					path.resolve(import.meta.dirname, '../../../test-workspace/component-meta/vapor', fileName),
				);
				return {
					type: meta.type,
					props: meta.props.filter(prop => !prop.global).map(({ name, type, required }) => ({ name, type, required })),
					globalProps: meta.props.filter(prop => prop.global).map(({ name }) => name),
					events: meta.events.map(({ name, type }) => ({ name, type })).sort((a, b) => a.name.localeCompare(b.name)),
					slots: meta.slots.map(({ name, type }) => ({ name, type })),
					exposed: meta.exposed.map(({ name, type }) => ({ name, type })),
				};
			};
			const vapor = summarize('component.vue');
			const vdom = summarize('component-vdom.vue');

			// a Vapor component reads as its VDOM twin, but for the reserved props Vue gives each kind
			assert.deepStrictEqual(vapor, {
				...vdom,
				globalProps: ['key', 'ref', 'ref_for', 'ref_key', 'class', 'style'],
			});
			assert.deepStrictEqual(vdom, {
				type: TypeMeta.Class,
				props: [
					{ name: 'msg', type: 'string', required: true },
					{ name: 'count', type: 'number | undefined', required: false },
					{ name: 'val', type: 'string | undefined', required: false },
				],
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
				events: [
					{ name: 'ping', type: '[n: number]' },
					{ name: 'update:val', type: '[value: string | undefined]' },
				],
				slots: [
					{ name: 'default', type: '{ x: number; }' },
					{ name: 'title', type: '{ y: string; }' },
				],
				exposed: [{ name: 'focus', type: '() => void' }],
			});
		});

		test('non-component', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/non-component/component.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Unknown);
		});

		test('ts-component', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/ts-component/component.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const a = meta.props.find(prop =>
				prop.name === 'foo'
				&& prop.required
				&& prop.type === 'string'
			);
			const b = meta.props.find(prop =>
				prop.name === 'bar'
				&& !prop.required
				&& prop.type === 'number | undefined'
			);

			assert.notStrictEqual(a, undefined);
			assert.notStrictEqual(b, undefined);
		});

		test('ts-component.tsx', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/ts-component/component-tsx.tsx',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const a = meta.props.find(prop =>
				prop.name === 'foo'
				&& prop.required
				&& prop.type === 'string'
			);
			const b = meta.props.find(prop =>
				prop.name === 'bar'
				&& !prop.required
				&& prop.type === 'number | undefined'
			);

			assert.notStrictEqual(a, undefined);
			assert.notStrictEqual(b, undefined);
		});

		test('ts-named-exports', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/ts-named-export/component.ts',
			);

			const exportNames = checker.getExportNames(componentPath);
			assert.deepStrictEqual(exportNames, ['Foo', 'Bar']);

			const Foo = checker.getComponentMeta(componentPath, 'Foo');
			const Bar = checker.getComponentMeta(componentPath, 'Bar');

			assert.deepStrictEqual(Foo.type, TypeMeta.Class);
			assert.deepStrictEqual(Bar.type, TypeMeta.Class);

			const a = Foo.props.find(prop =>
				prop.name === 'foo'
				&& prop.required
				&& prop.type === 'string'
			);
			const b = Bar.props.find(prop =>
				prop.name === 'bar'
				&& !prop.required
				&& prop.type === 'number | undefined'
			);

			assert.notStrictEqual(a, undefined);
			assert.notStrictEqual(b, undefined);
		});

		test('exports without an initializer', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/re-export/index.ts',
			);

			const foo = checker.getExportNames(componentPath).map(exportName => {
				const prop = checker.getComponentMeta(componentPath, exportName).props.find(prop => prop.name === 'foo');
				return [exportName, prop?.type, prop?.default];
			});
			assert.deepStrictEqual(foo, [
				['Functional', 'boolean | undefined', undefined],
				['ReExported', 'boolean | undefined', 'false'],
				['Model', 'boolean | undefined', 'false'],
				['default', 'boolean | undefined', 'false'],
				['Declared', 'boolean | undefined', undefined],
			]);
		});

		test('options-api', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/options-api/component.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);

			const submitEvent = meta.events.find(evt => evt.name === 'submit');
			assert.deepStrictEqual(markFunctions(submitEvent), {
				declarations: [],
				description: '',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				name: 'submit',
				rawType: undefined,
				schema: [
					{
						kind: 'object',
						schema: {
							email: {
								declarations: [],
								default: undefined,
								description: 'email of user',
								getDeclarations: '[Function]',
								getTypeObject: '[Function]',
								global: false,
								name: 'email',
								rawType: undefined,
								required: true,
								schema: 'string',
								tags: [],
								type: 'string',
							},
							password: {
								declarations: [],
								default: undefined,
								description: 'password of same user',
								getDeclarations: '[Function]',
								getTypeObject: '[Function]',
								global: false,
								name: 'password',
								rawType: undefined,
								required: true,
								schema: 'string',
								tags: [],
								type: 'string',
							},
						},
						type: 'SubmitPayload',
					},
				],
				signature: '(event: "submit", args_0: SubmitPayload): void',
				tags: [],
				type: '[SubmitPayload]',
			});

			const propNumberDefault = meta.props.find(prop => prop.name === 'numberDefault');
			assert.deepStrictEqual(markFunctions(propNumberDefault), {
				declarations: [],
				default: '42',
				description: 'Default number',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'numberDefault',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'number',
					],
					type: 'number | undefined',
				},
				tags: [],
				type: 'number | undefined',
			});

			const propObjectDefault = meta.props.find(prop => prop.name === 'objectDefault');
			assert.deepStrictEqual(markFunctions(propObjectDefault), {
				declarations: [],
				default: dedent`
					{
					    foo: 'bar',
					}
				`,
				description: 'Default function Object',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'objectDefault',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						'Record<string, any>',
					],
					type: 'Record<string, any> | undefined',
				},
				tags: [],
				type: 'Record<string, any> | undefined',
			});

			const propObjectMethodDefault = meta.props.find(prop => prop.name === 'objectMethodDefault');
			assert.strictEqual(
				propObjectMethodDefault?.default,
				dedent`
					{
					    foo: 'bar',
					}
				`,
			);

			const propArrayDefault = meta.props.find(prop => prop.name === 'arrayDefault');
			assert.deepStrictEqual(markFunctions(propArrayDefault), {
				declarations: [],
				default: '[1, 2, 3]',
				description: 'Default function Array',
				getDeclarations: '[Function]',
				getTypeObject: '[Function]',
				global: false,
				name: 'arrayDefault',
				rawType: undefined,
				required: false,
				schema: {
					kind: 'enum',
					schema: [
						'undefined',
						{
							kind: 'array',
							schema: [
								'unknown',
							],
							type: 'unknown[]',
						},
					],
					type: 'unknown[] | undefined',
				},
				tags: [],
				type: 'unknown[] | undefined',
			});
		});

		test('js-component (script setup)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/js-component/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);
			assert.deepStrictEqual(
				meta.props.filter(prop => !prop.global).map(prop => [prop.name, prop.type, prop.required]),
				[
					['bar', 'number | undefined', false],
					['foo', 'string', true],
				],
			);
			assert.deepStrictEqual(meta.slots.map(slot => [slot.name, slot.type]), [['header', '{ count: number; }']]);
		});

		test('js-component (options api)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/js-component/component-options.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.deepStrictEqual(meta.type, TypeMeta.Class);
			assert.deepStrictEqual(
				meta.props.filter(prop => !prop.global).map(prop => [prop.name, prop.type, prop.required]),
				[
					['foo', 'string', true],
				],
			);
			assert.deepStrictEqual(meta.events.map(event => event.name), ['change', 'update']);
		});

		test('component-name-description (vue)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/component-name-description/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.strictEqual(meta.name, 'MyComponent');
			assert.strictEqual(meta.description, 'My awesome component description');
			assert.deepStrictEqual(meta.tags, [
				{ name: 'since', text: '1.2.0' },
				{ name: 'example', text: '<MyComponent title="Hello" />' },
			]);
			assert.deepStrictEqual(meta.type, TypeMeta.Class);
		});

		test('component-name-description (ts)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/component-name-description/component-ts.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.strictEqual(meta.name, 'TsComponent');
			assert.strictEqual(meta.description, 'TypeScript component with description');
			assert.deepStrictEqual(meta.tags, [
				{ name: 'deprecated', text: 'Use MyComponent instead' },
			]);
			assert.deepStrictEqual(meta.type, TypeMeta.Class);
		});

		test('component-name-description (js)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/component-name-description/component-js.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.strictEqual(meta.name, 'JsComponent');
			assert.strictEqual(meta.description, 'JavaScript component with description');
			assert.deepStrictEqual(meta.tags, [
				{ name: 'since', text: '1.2.0' },
			]);
			assert.deepStrictEqual(meta.type, TypeMeta.Class);
		});

		test('component-name-description (tags only)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/component-name-description/component-tags-only.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.strictEqual(meta.name, 'TagsOnlyComponent');
			assert.strictEqual(meta.description, undefined);
			assert.deepStrictEqual(meta.tags, [
				{ name: 'since', text: '2.0.0' },
			]);
		});

		test('component-no-name (vue)', () => {
			const componentPath = path.resolve(
				import.meta.dirname,
				'../../../test-workspace/component-meta/component-name-description/component-no-name.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			assert.strictEqual(meta.name, undefined);
			assert.strictEqual(meta.description, undefined);
			assert.deepStrictEqual(meta.tags, []);
			assert.deepStrictEqual(meta.type, TypeMeta.Class);
		});
	});

const checkerOptions: MetaCheckerOptions = {
	schema: { ignore: ['MyIgnoredNestedProps'] },
	printer: { newLine: 1 },
};
const tsconfigChecker = createChecker(
	path.resolve(import.meta.dirname, '../../../test-workspace/component-meta/tsconfig.json'),
	checkerOptions,
);
const noTsConfigChecker = createCheckerByJson(
	path.resolve(import.meta.dirname, '../../../test-workspace/component-meta'),
	{
		'extends': '../tsconfig.base.json',
		'include': [
			'**/*',
		],
	},
	checkerOptions,
);

worker(tsconfigChecker, true);
worker(noTsConfigChecker, false);

describe('component name', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': ['empty-component/**/*'],
		},
		checkerOptions,
	);
	const componentPath = path.join(rootDir, 'empty-component/named.vue');
	const entryPath = path.join(rootDir, 'empty-component/named-entry.ts');

	function getName(source: string) {
		checker.updateFile(componentPath, source);
		return checker.getComponentMeta(componentPath).name;
	}

	test('defineOptions', () => {
		assert.strictEqual(getName(`<script setup lang="ts">defineOptions({ name: 'Setup' })</script>`), 'Setup');
		assert.strictEqual(getName(`<script setup lang="ts">defineOptions({ name: 'Self' } as const)</script>`), 'Self');
		// the default export of the generated code is a cast in a JSDoc comment
		assert.strictEqual(getName(`<script setup>defineOptions({ name: 'Setup' })</script>`), 'Setup');
	});

	test('<script> beside <script setup>', () => {
		assert.strictEqual(
			getName(`<script>export default { name: 'Script' }</script>\n<script setup>const count = 1</script>`),
			'Script',
		);
	});

	test('defineOptions wins over <script>, as in the code that Vue compiles', () => {
		assert.strictEqual(
			getName(`<script>export default { name: 'Script' }</script>
<script setup>defineOptions({ name: 'Setup' })</script>`),
			'Setup',
		);
	});

	test('re-exports have the name of the component, other components of the file their own', () => {
		checker.updateFile(
			componentPath,
			`<script lang="ts">
import { defineComponent } from 'vue';
export const Named = defineComponent({ name: 'Named' });
export const Unnamed = defineComponent({});
</script>
<script setup lang="ts">defineOptions({ name: 'Setup' })</script>`,
		);
		checker.updateFile(
			entryPath,
			`import Comp, { Unnamed } from './named.vue';
export { default as Direct } from './named.vue';
export const Alias = Comp;
export { Unnamed };
export default Comp;`,
		);
		const getNames = (file: string) =>
			Object.fromEntries(
				checker.getExportNames(file).map(name => [name, checker.getComponentMeta(file, name).name]),
			);

		assert.deepStrictEqual(getNames(componentPath), { Named: 'Named', Unnamed: undefined, default: 'Setup' });
		assert.deepStrictEqual(getNames(entryPath), {
			Direct: 'Setup',
			Alias: 'Setup',
			Unnamed: undefined,
			default: 'Setup',
		});
	});
});

describe('strictNullChecks', () => {
	const strictChecker = createCheckerByJson(
		path.resolve(import.meta.dirname, '../../../test-workspace/component-meta'),
		{
			'extends': '../tsconfig.base.json',
			'compilerOptions': {
				'strict': true,
			},
			'include': [
				'generic/**/*',
			],
		},
		checkerOptions,
	);

	test('reference-type-exposed w/ generic', () => {
		const componentPath = path.resolve(
			import.meta.dirname,
			'../../../test-workspace/component-meta/generic/component.vue',
		);
		const meta = strictChecker.getComponentMeta(componentPath);

		assert.deepStrictEqual(meta.type, TypeMeta.Function);
		assert.deepStrictEqual(meta.exposed.map(({ name, type }) => ({ name, type })), [
			{ name: 'baz', type: 'number' },
		]);
	});
});

describe('project scope', () => {
	const scopedChecker = createCheckerByJson(
		path.resolve(import.meta.dirname, '../../../test-workspace/component-meta'),
		{
			'extends': '../tsconfig.base.json',
			'include': [
				'empty-component/**/*',
			],
		},
		checkerOptions,
	);
	const outsidePath = path.resolve(
		import.meta.dirname,
		'../../../test-workspace/component-meta/reference-type-props/component.vue',
	);

	test('component outside the project', () => {
		assert.throws(() => scopedChecker.getExportNames(outsidePath));
		assert.throws(() => scopedChecker.getComponentMeta(outsidePath));
	});

	test('component outside the project (program unchanged)', () => {
		const before = scopedChecker.getProgram()!.getRootFileNames();

		assert.throws(() => scopedChecker.getExportNames(outsidePath));
		assert.deepStrictEqual(scopedChecker.getProgram()!.getRootFileNames(), before);
	});

	test('component outside the project w/ updateFile', () => {
		scopedChecker.updateFile(outsidePath, fs.readFileSync(outsidePath, 'utf8'));

		assert.ok(scopedChecker.getExportNames(outsidePath).includes('default'));
	});
});

describe('checker deleteFile', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': [
				'empty-component/**/*',
			],
		},
		checkerOptions,
	);

	// in-memory files
	const consumerPath = path.join(rootDir, 'empty-component/delete-file-consumer.vue');
	const depPath = path.join(rootDir, 'empty-component/delete-file-dep.ts');

	test('deleted in-memory file no longer resolves', () => {
		checker.updateFile(depPath, `export interface DepProps { foo: string }`);
		checker.updateFile(
			consumerPath,
			`<script setup lang="ts">
import type { DepProps } from './delete-file-dep';
defineProps<DepProps>();
</script>`,
		);

		const propNames = (p: string) => checker.getComponentMeta(p).props.map(prop => prop.name);
		assert.ok(propNames(consumerPath).includes('foo'));

		checker.deleteFile(depPath);

		assert.ok(!propNames(consumerPath).includes('foo'));

		checker.deleteFile(consumerPath);

		assert.throws(() => checker.getComponentMeta(consumerPath));
	});
});

describe('checker reload', () => {
	test('reads the vueCompilerOptions again', () => {
		const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
		const json: Record<string, any> = {
			'extends': '../tsconfig.base.json',
			'include': ['#reload/**/*'],
		};
		const checker = createCheckerByJson(rootDir, json, checkerOptions);
		const componentPath = path.join(rootDir, '#reload/component.md');
		assert.throws(() => checker.getComponentMeta(componentPath));

		json['vueCompilerOptions'] = { vitePressExtensions: ['.md'] };
		checker.reload();

		const props = checker.getComponentMeta(componentPath).props.filter(prop => !prop.global);
		assert.deepStrictEqual(props.map(prop => [prop.name, prop.type]), [['title', 'string']]);
	});
});

describe('callback props', () => {
	test('the schema lists the parameters', () => {
		const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
		const checker = createCheckerByJson(
			rootDir,
			{
				'extends': '../tsconfig.base.json',
				'include': ['empty-component/**/*'],
			},
			checkerOptions,
		);
		const componentPath = path.join(rootDir, 'empty-component/callback-props.vue');
		checker.updateFile(
			componentPath,
			`<script setup lang="ts">
defineProps<{
	params: (n: number, xs: string[]) => void;
	rest: (...args: [n: number, s: string]) => void;
	none: () => void;
}>();
</script>`,
		);
		const props = checker.getComponentMeta(componentPath).props;
		const schemaOf = (name: string) => {
			const schema = props.find(prop => prop.name === name)!.schema;
			assert.ok(typeof schema === 'object' && schema.kind === 'event');
			return schema.schema;
		};

		assert.deepStrictEqual(schemaOf('params'), [
			'number',
			{ kind: 'array', type: 'string[]', schema: ['string'] },
		]);
		assert.deepStrictEqual(schemaOf('rest'), ['number', 'string']);
		assert.deepStrictEqual(schemaOf('none'), undefined);
		checker.deleteFile(componentPath);
	});
});

describe('defaults of props', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': ['empty-component/**/*'],
		},
		checkerOptions,
	);
	const componentPath = path.join(rootDir, 'empty-component/function-defaults.vue');

	function getDefaults(source: string, exportName?: string) {
		checker.updateFile(componentPath, source);
		const props = checker.getComponentMeta(componentPath, exportName).props.filter(prop => !prop.global);
		return Object.fromEntries(props.map(prop => [prop.name, prop.default]));
	}

	// Vue gives a prop of `type: Function` its default as it is, and calls the default of any other prop
	test('props options', () => {
		assert.deepStrictEqual(
			getDefaults(`<script lang="ts">
import { defineComponent, type PropType } from 'vue';
export default defineComponent({
	props: {
		fn: { type: Function, default: () => 1 },
		typed: { type: Function as PropType<(a: string) => number>, default: (a: string) => a.length },
		list: { type: Array as PropType<string[]>, default: () => [] },
		either: { type: [Function, Array], default: () => [] },
	},
});
</script>`),
			{ fn: '() => 1', typed: '(a: string) => a.length', list: '[]', either: '[]' },
		);
	});

	test('withDefaults', () => {
		assert.deepStrictEqual(
			getDefaults(`<script setup lang="ts">
withDefaults(defineProps<{ fn?: () => number; list?: string[]; either?: (() => string[]) | string[] }>(), {
	fn: () => 1,
	list: () => [],
	either: () => [],
});
</script>`),
			{ fn: '() => 1', list: '[]', either: '[]' },
		);
	});

	test('`<script>` beside `<script setup>`', () => {
		const script = `<script lang="ts">
export default { props: { size: { type: String, default: 'large' }, fn: { type: Function, default: () => 1 }, required: { type: String, required: true } } };
</script>`;
		assert.deepStrictEqual(
			getDefaults(`${script}<script setup lang="ts">const count = 1;</script>`),
			{ size: `'large'`, fn: '() => 1', required: undefined },
		);
		// options that the syntax does not show
		assert.deepStrictEqual(
			getDefaults(`<script lang="ts">
const base = { props: { size: { type: String, default: 'large' }, required: { type: String, required: true as const } } };
export default { ...base };
</script><script setup lang="ts">const count = 1;</script>`),
			{ size: `'large'`, required: undefined },
		);
	});

	test('defineModel', () => {
		const { modelValue, list } = getDefaults(`<script setup lang="ts">
defineModel<() => number>({ default: () => 1 });
defineModel<string[]>('list', { default: () => [] });
</script>`);
		assert.deepStrictEqual({ modelValue, list }, { modelValue: '() => 1', list: '[]' });
	});

	test('another component of the file', () => {
		const source = `<script lang="ts">
import { defineComponent } from 'vue';
export const Other = defineComponent({ props: { size: String } });
</script>
<script setup lang="ts">
withDefaults(defineProps<{ size?: string }>(), { size: 'large' });
</script>`;
		assert.deepStrictEqual(getDefaults(source), { size: '"large"' });
		assert.deepStrictEqual(getDefaults(source, 'Other'), { size: undefined });
	});
});

describe('props of a union', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': ['empty-component/**/*'],
		},
		checkerOptions,
	);
	const componentPath = path.join(rootDir, 'empty-component/union-props.vue');

	function getProps(source: string) {
		checker.updateFile(componentPath, source);
		return checker.getComponentMeta(componentPath).props
			.filter(prop => !prop.global)
			.map(({ name, type, required, description, default: _default }) => ({
				name,
				type,
				required,
				...description && { description },
				..._default && { default: _default },
			}));
	}

	// a prop that only some of the members have can be left out
	const props = `{ label?: string } & (
	| {
		kind: 'link';
		/** Where the link goes */
		href: string;
		size: number;
	}
	| { kind: 'button'; size: string; submit?: boolean }
	| { kind: 'text' }
)`;
	const expected = [
		{ name: 'label', type: 'string | undefined', required: false },
		{ name: 'kind', type: '"link" | "button" | "text"', required: true },
		{ name: 'href', type: 'string | undefined', required: false, description: 'Where the link goes' },
		{ name: 'size', type: 'string | number | undefined', required: false },
		{ name: 'submit', type: 'boolean | undefined', required: false },
	];

	test('defineProps', () => {
		assert.deepStrictEqual(getProps(`<script setup lang="ts">defineProps<${props}>();</script>`), expected);
	});

	test('generic component', () => {
		assert.deepStrictEqual(
			getProps(`<script setup lang="ts" generic="T">defineProps<{ value: T } & ${props}>();</script>`),
			[{ name: 'value', type: 'T', required: true }, ...expected],
		);
	});

	test('defaults', () => {
		const source = `defineProps<{ kind: 'link'; href?: string } | { kind: 'button'; submit?: boolean }>()`;
		const expected = [
			{ name: 'kind', type: '"link" | "button"', required: true },
			{ name: 'href', type: 'string | undefined', required: false, default: '"/"' },
			{ name: 'submit', type: 'boolean | undefined', required: false },
		];
		assert.deepStrictEqual(
			getProps(`<script setup lang="ts">withDefaults(${source}, { href: '/' });</script>`),
			expected,
		);
		assert.deepStrictEqual(
			getProps(`<script setup lang="ts">const { href = '/' } = ${source};</script>`),
			expected,
		);
	});

	// `getComponentMeta` is asked about every export of a file, and not only components
	test('exported functions', () => {
		const getExportedProps = (parameter: string) => {
			checker.updateFile(
				componentPath,
				`<script lang="ts">
class A { private a = 1; c = this.a; }
class B { private a = 1; c = this.a; d = 2; }
export function fn(${parameter}) {}
export { A, B };
</script>
<script setup lang="ts">defineProps<{ amount: number }>();</script>`,
			);
			return checker.getComponentMeta(componentPath, 'fn').props.map(({ name, required }) => ({ name, required }));
		};
		for (
			const parameter of ['value?: string', 'value?: string[]', 'value: Date | null', 'value?: Map<string, 1>']
		) {
			assert.deepStrictEqual(getExportedProps(parameter), [], parameter);
		}
		assert.deepStrictEqual(
			getExportedProps('value: string | number').map(({ name }) => name),
			['toString', 'valueOf', 'toLocaleString'],
		);
		assert.deepStrictEqual(getExportedProps('value: A | B'), [
			{ name: 'c', required: true },
			{ name: 'd', required: false },
		]);
		const names = getExportedProps('value: string[] | Set<string>').map(({ name }) => name);
		assert.ok(names.includes('length') && names.includes('size') && names.some(name => name.startsWith('__@iterator')));
	});
});

describe('event arguments', () => {
	test('the schema has a union of tuples', () => {
		const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
		const checker = createCheckerByJson(
			rootDir,
			{
				'extends': '../tsconfig.base.json',
				'include': ['empty-component/**/*'],
			},
			checkerOptions,
		);
		const componentPath = path.join(rootDir, 'empty-component/event-arguments.vue');
		checker.updateFile(
			componentPath,
			`<script setup lang="ts">
defineEmits<{ change: [a: string] | [a: number, b: string] }>();
</script>`,
		);
		const [event] = checker.getComponentMeta(componentPath).events;

		assert.deepStrictEqual(event!.schema, [{
			kind: 'enum',
			type: '[a: string] | [a: number, b: string]',
			schema: [
				{ kind: 'array', type: '[a: string]', schema: ['string'] },
				{ kind: 'array', type: '[a: number, b: string]', schema: ['number', 'string'] },
			],
		}]);
	});
});

describe('documentation of events', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': ['empty-component/**/*'],
		},
		checkerOptions,
	);
	const componentPath = path.join(rootDir, 'empty-component/event-docs.vue');

	function getEvents(source: string, exportName?: string) {
		checker.updateFile(componentPath, source);
		return checker.getComponentMeta(componentPath, exportName).events;
	}

	function getDocs(source: string, exportName?: string) {
		return Object.fromEntries(
			getEvents(source, exportName).map(({ name, description, tags }) => [name, { description, tags }]),
		);
	}

	test('properties of a type', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts">
interface CloseEmits {
	/** Closes the dialog */
	close: [];
}
interface Emits extends CloseEmits {
	/**
	 * Saves the item
	 * @deprecated use \`store\`
	 */
	save: [id: number, force?: boolean];
	reset: [];
}
defineEmits<Emits>();
</script>`),
			{
				close: { description: 'Closes the dialog', tags: [] },
				save: { description: 'Saves the item', tags: [{ name: 'deprecated', text: 'use `store`' }] },
				reset: { description: '', tags: [] },
			},
		);
	});

	test('call signatures', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts">
defineEmits<{
	/**
	 * Saves the item
	 * @since 1.2.0
	 */
	(e: 'save', id: number): void;
	/** Shows or hides the dialog */
	(e: 'open' | 'close'): void;
}>();
</script>`),
			{
				save: { description: 'Saves the item', tags: [{ name: 'since', text: '1.2.0' }] },
				open: { description: 'Shows or hides the dialog', tags: [] },
				close: { description: 'Shows or hides the dialog', tags: [] },
			},
		);
	});

	test('overloads of an event', () => {
		const emits = `defineEmits<{
	/**
	 * Saves by id
	 * @since 1.2.0
	 */
	(e: 'save', id: number): void;
	/** Saves by name */
	(e: 'save', name: string): void;
}>();`;
		const id = { description: 'Saves by id', tags: [{ name: 'since', text: '1.2.0' }] };
		const name = { description: 'Saves by name', tags: [] };

		// one event with the arguments of both
		assert.deepStrictEqual(getDocs(`<script setup lang="ts">${emits}</script>`), {
			save: { description: 'Saves by id\nSaves by name', tags: id.tags },
		});
		// an event for each
		assert.deepStrictEqual(
			getEvents(`<script setup lang="ts" generic="T">${emits}</script>`)
				.map(({ description, tags }) => ({ description, tags })),
			[id, name],
		);
	});

	test('other calls of the name `defineEmits`', () => {
		const other = `function other() {
	defineEmits<{
		/** Not an event */
		save: [];
	}>();
}`;
		const macro = `defineEmits<{
	/** Saves the item */
	save: [id: number];
}>();`;
		const docs = { save: { description: 'Saves the item', tags: [] } };
		assert.deepStrictEqual(
			getDocs(`<script lang="ts">${other}</script><script setup lang="ts">${macro}</script>`),
			docs,
		);
		assert.deepStrictEqual(getDocs(`<script setup lang="ts">${other} ${macro}</script>`), docs);
	});

	test('generic component', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts" generic="T">
defineEmits<{
	/** Picks a row */
	pick: [row: T];
}>();
</script>`),
			{ pick: { description: 'Picks a row', tags: [] } },
		);
	});

	test('options of defineEmits', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup>
defineEmits({
	/** Saves the item */
	save: null,
});
defineModel();
</script>`),
			{
				save: { description: 'Saves the item', tags: [] },
				'update:modelValue': { description: '', tags: [] },
			},
		);
	});

	test('Options API', () => {
		assert.deepStrictEqual(
			getDocs(`<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	emits: {
		/** Saves the item */
		save: (id: number) => id > 0,
	},
});
</script>`),
			{ save: { description: 'Saves the item', tags: [] } },
		);
	});

	test('`<script>` beside `<script setup>`', () => {
		const script = `<script lang="ts">
export default {
	emits: {
		/** Saves the item */
		save: (_id: number) => true,
	},
};
</script>`;
		const save = { save: { description: 'Saves the item', tags: [] } };
		const setup = `const count = 1;`;
		assert.deepStrictEqual(getDocs(`${script}<script setup lang="ts">${setup}</script>`), save);
		assert.deepStrictEqual(getDocs(`${script}<script setup lang="ts" generic="T">${setup}</script>`), save);
		// options that the syntax does not show
		const spread = script.replace('export default', 'const base =').replace(
			'</script>',
			'export default { ...base };\n</script>',
		);
		assert.deepStrictEqual(getDocs(`${spread}<script setup lang="ts">${setup}</script>`), save);
		assert.deepStrictEqual(getDocs(`${spread}<script setup lang="ts" generic="T">${setup}</script>`), save);
		// Vue takes the events of the macros instead
		assert.deepStrictEqual(
			getDocs(`${script}<script setup lang="ts">defineEmits(['close']);</script>`),
			{ close: { description: '', tags: [] } },
		);
	});

	// `filter` and `sort` are methods of the array, too
	test('emits array', () => {
		const docs = { filter: { description: '', tags: [] }, sort: { description: '', tags: [] } };
		assert.deepStrictEqual(getDocs(`<script setup> defineEmits(['filter', 'sort']); </script>`), docs);
		assert.deepStrictEqual(getDocs(`<script> export default { emits: ['filter', 'sort'] }; </script>`), docs);
	});

	test('another component of the file', () => {
		const source = `<script lang="ts">
import { defineComponent } from 'vue';
export const Other = defineComponent({ emits: { save: null } });
</script>
<script setup lang="ts">
defineEmits<{
	/** Saves the item */
	save: [id: number];
}>();
</script>`;
		assert.deepStrictEqual(getDocs(source), { save: { description: 'Saves the item', tags: [] } });
		assert.deepStrictEqual(getDocs(source, 'Other'), { save: { description: '', tags: [] } });
	});

	test('declarations', () => {
		for (const declaration of ['save: [id: number]', `(e: 'save', id: number): void`]) {
			const source = `<script setup lang="ts"> defineEmits<{ ${declaration} }>(); </script>`;
			const [event] = getEvents(source);
			assert.deepStrictEqual(
				event!.getDeclarations().map(({ file, range }) => [path.basename(file), source.slice(...range)]),
				[['event-docs.vue', declaration]],
			);
		}
	});
});

describe('documentation of exposed members', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': ['empty-component/**/*'],
		},
		checkerOptions,
	);
	const componentPath = path.join(rootDir, 'empty-component/exposed-docs.vue');
	const dependencyPath = path.join(rootDir, 'empty-component/exposed-docs-dep.ts');

	function getDocs(source: string) {
		checker.updateFile(componentPath, source);
		const { exposed } = checker.getComponentMeta(componentPath);
		return Object.fromEntries(exposed.map(({ name, description, tags }) => [name, { description, tags }]));
	}

	const members = `/** Number of items */
const count = ref(0);
/**
 * Focuses the input
 * @since 1.2.0
 */
function focus() {}`;
	const docs = {
		count: { description: 'Number of items', tags: [] },
		focus: { description: 'Focuses the input', tags: [{ name: 'since', text: '1.2.0' }] },
	};

	test('shorthand in defineExpose', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts">
import { ref } from 'vue';
${members}
defineExpose({ count, focus });
</script>`),
			docs,
		);
	});

	test('docs of the shorthand win', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts">
/** Internal */
function focus() {}
/** Internal */
function blur() {}
defineExpose({
	/** Focuses the input */
	focus,
	/** @deprecated */
	blur,
});
</script>`),
			{
				focus: { description: 'Focuses the input', tags: [] },
				blur: { description: '', tags: [{ name: 'deprecated', text: undefined }] },
			},
		);
	});

	test('generic component', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts" generic="T">
import { ref } from 'vue';
${members}
defineExpose({ count, focus });
</script>`),
			docs,
		);
	});

	test('imported function', () => {
		checker.updateFile(
			dependencyPath,
			`/** Focuses the input */
export function focus() {}`,
		);
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts">
import { focus } from './exposed-docs-dep';
defineExpose({ focus });
</script>`),
			{ focus: { description: 'Focuses the input', tags: [] } },
		);
	});

	test('Options API', () => {
		assert.deepStrictEqual(
			getDocs(`<script lang="ts">
import { defineComponent, ref } from 'vue';
export default defineComponent({
	setup() {
		${members}
		return { count, focus };
	},
});
</script>`),
			docs,
		);
	});

	test('type argument of defineExpose', () => {
		assert.deepStrictEqual(
			getDocs(`<script setup lang="ts">
interface Exposed {
	/** Focuses the input */
	focus(): void;
}
/** Internal */
function focus() {}
defineExpose<Exposed>({ focus });
</script>`),
			{ focus: { description: 'Focuses the input', tags: [] } },
		);
	});
});

describe('prop names with leading underscores or hyphens', () => {
	const rootDir = path.resolve(import.meta.dirname, '../../../test-workspace/component-meta');
	const checker = createCheckerByJson(
		rootDir,
		{
			'extends': '../tsconfig.base.json',
			'include': ['empty-component/**/*'],
		},
		checkerOptions,
	);
	const componentPath = path.join(rootDir, 'empty-component/leading-underscores.vue');

	function getMeta(source: string) {
		checker.updateFile(componentPath, source);
		const { props, events } = checker.getComponentMeta(componentPath);
		const defaults = Object.fromEntries(props.filter(prop => !prop.global).map(prop => [prop.name, prop.default]));
		return { props, events, defaults };
	}

	const propsType = '{ __typename?: string; __id?: number; ___triple?: number; _single?: boolean }';
	const expectedDefaults = { __typename: '"User"', __id: '1', ___triple: '3', _single: 'true' };

	test('withDefaults', () => {
		const { defaults } = getMeta(`<script setup lang="ts">
withDefaults(defineProps<${propsType}>(), { __typename: 'User', __id: 1, ___triple: 3, _single: true });
</script>`);

		assert.deepStrictEqual(defaults, expectedDefaults);
	});

	test('withDefaults keeps shorthand property references', () => {
		const { defaults } = getMeta(`<script lang="ts">
const label = 'Hello';
const count = 1;
const items = () => ['item'];
const type = 'primary';
const __typename = 'User';
const ___triple = 3;
</script>
<script setup lang="ts">
withDefaults(defineProps<{
	label?: string;
	count?: number;
	items?: string[];
	type?: string;
	__typename?: string;
	___triple?: number;
}>(), {
	// Display label
	label,
	/** Initial count */
	count,
	items,
	type,
	__typename,
	___triple,
});
</script>`);

		assert.deepStrictEqual(defaults, {
			label: 'label',
			count: 'count',
			items: 'items',
			type: 'type',
			__typename: '__typename',
			___triple: '___triple',
		});
	});

	test('withDefaults mixes shorthand and explicit members in a wrapped object', () => {
		const { defaults } = getMeta(`<script setup lang="ts">
const label = 'Hello';
withDefaults(defineProps<{
	label?: string;
	explicit?: string;
	method?: number[];
	arrow?: number[];
	'foo-bar'?: number;
}>(), ({
	label,
	explicit: label,
	method() { return [1]; },
	arrow: () => [2],
	'foo-bar': 3,
} as const));
</script>`);

		assert.deepStrictEqual(defaults, {
			label: 'label',
			explicit: 'label',
			method: '[1]',
			arrow: '[2]',
			'foo-bar': '3',
		});
	});

	for (const member of ["label = 'fallback'", 'label?', 'label!', 'readonly label']) {
		test(`withDefaults ignores invalid shorthand member ${member}`, () => {
			const { defaults } = getMeta(`<script setup lang="ts">
withDefaults(defineProps<{ label?: string; 'foo-bar'?: number }>(), { ${member}, 'foo-bar': 1 });
</script>`);

			assert.deepStrictEqual(defaults, { label: undefined, 'foo-bar': '1' });
		});
	}

	test('quoted default keys in defineModel', () => {
		const model = getMeta(`<script setup lang="ts">
defineModel<string>('label', { 'default': 'ok' });
defineModel<string>('computed', { ['default']: 'ok' });
</script>`);
		assert.deepStrictEqual(model.defaults, { label: '"ok"', computed: '"ok"' });
	});

	test('quoted default keys in the Options API', () => {
		const options = getMeta(`<script lang="ts">
export default {
	props: { label: { type: String, "default": 'ok' } },
};
</script>`);
		assert.deepStrictEqual(options.defaults, { label: "'ok'" });
	});

	test('shorthand options do not supply defaults in defineModel or the Options API', () => {
		const model = getMeta(`<script setup lang="ts">
const required = false;
defineModel<string>('__value', { required });
defineModel<string>('__other', { required, default: 'ok' });
</script>`);
		assert.deepStrictEqual(model.defaults, { __value: undefined, __other: '"ok"' });

		const options = getMeta(`<script lang="ts">
const type = String;
export default {
	props: { __value: { type }, __other: { type, default: 'ok' } },
};
</script>`);
		assert.deepStrictEqual(options.defaults, { __value: undefined, __other: "'ok'" });
	});

	test('reactive props destructuring', () => {
		const { defaults } = getMeta(`<script setup lang="ts">
const { __typename = 'User', __id = 1, ___triple = 3, _single = true } = defineProps<${propsType}>();
</script>`);

		assert.deepStrictEqual(defaults, expectedDefaults);
	});

	test('defineModel', () => {
		const { defaults, events } = getMeta(`<script setup lang="ts">
defineModel<string>('__value', { default: 'ok' });
</script>`);

		assert.deepStrictEqual(defaults, { __value: '"ok"' });
		assert.deepStrictEqual(events.map(event => event.name), ['update:__value']);
	});

	test('defineModel defaults use camelized prop names', () => {
		const { defaults } = getMeta(`<script setup lang="ts">
withDefaults(defineProps<{ 'display-name'?: string; 'foo-Bar'?: number }>(), { 'display-name': 'JD', 'foo-Bar': 42 });
defineModel<string>('first-name', { default: 'John' });
defineModel<string>('first-middle-name', { default: () => 'Paul' });
defineModel<number[]>('__my-value', { default() { return [1]; } });
defineModel('item-count', { default: 2 });
defineModel<string>('foo--bar', { default: 'model' });
defineModel<string>('trailing-', { default: 'end' });
defineModel<string>('lastName', { default: 'Doe' });
defineModel<boolean>({ default: false });
</script>`);

		assert.deepStrictEqual(defaults, {
			'display-name': '"JD"',
			'foo-Bar': '42',
			firstName: '"John"',
			firstMiddleName: '"Paul"',
			__myValue: '[1]',
			itemCount: '2',
			fooBar: '"model"',
			trailing: '"end"',
			lastName: '"Doe"',
			modelValue: 'false',
		});
	});

	test('defineModel defaults preserve destructured prop defaults', () => {
		const { defaults } = getMeta(`<script setup lang="ts">
const { 'foo-Bar': fooBarProp = 42 } = defineProps<{ 'foo-Bar'?: number }>();
defineModel<string>('foo--bar', { default: 'model' });
</script>`);

		assert.deepStrictEqual(defaults, { 'foo-Bar': '42', fooBar: '"model"' });
	});

	test('defineModel defaults decode escapes after camelizing the prop name', () => {
		const { defaults } = getMeta(String.raw`<script setup lang="ts">
withDefaults(defineProps<{ "f\\x69rstName"?: number }>(), { "f\\x69rstName": 42 });
defineModel<string>("f\x69rst-name", { default: "model" });
defineModel<string>("last\u002dname", { default: "escaped" });
</script>`);

		assert.deepStrictEqual(defaults, {
			'f\\x69rstName': '42',
			firstName: '"model"',
			'last-name': '"escaped"',
		});
	});

	test('defaults of names that are written with escapes', () => {
		const destructured = getMeta(String.raw`<script setup lang="ts">
const { c\u006flor = 'red', si\u007ae: s = 1 } = definePr\u006fps<{ color?: string; size?: number }>();
</script>`);
		assert.deepStrictEqual(destructured.defaults, { color: '"red"', size: '1' });

		const { defaults } = getMeta(String.raw`<script setup lang="ts">
withDef\u0061ults(defineProps<{ color?: string }>(), { c\u006flor: 'red' });
defineModel<string>('size', { def\u0061ult: 's' });
</script>`);
		assert.deepStrictEqual(defaults, { color: '"red"', size: '"s"' });
	});

	test('nested object schema', () => {
		const { props } = getMeta(`<script setup lang="ts">
defineProps<{ item: { __typename: string; ___triple: number; _single: boolean; __proto__: string } }>();
</script>`);

		const schema = props.find(prop => prop.name === 'item')?.schema;
		assert.ok(typeof schema === 'object');
		assert.strictEqual(schema.kind, 'object');
		assert.ok(schema.schema);
		const names = ['__typename', '___triple', '_single', '__proto__'];
		assert.deepStrictEqual(Object.keys(schema.schema), names);
		assert.ok(Object.hasOwn(schema.schema, '__proto__'));
		assert.strictEqual(Object.getPrototypeOf(schema.schema), Object.prototype);
		const descriptor = Object.getOwnPropertyDescriptor(schema.schema, '__proto__');
		assert.strictEqual(descriptor?.enumerable, true);
		assert.strictEqual(descriptor?.writable, true);
		assert.strictEqual(descriptor?.configurable, true);
		for (const name of names) {
			assert.strictEqual(schema.schema[name]?.name, name);
		}
	});

	test('schema of an intersection with a primitive', () => {
		const { props } = getMeta(`<script setup lang="ts">
defineProps<{
	size: 'sm' | 'lg' | (string & {});
	id: string & { __brand: 'id' };
	count: number & {};
	item: { a: string } & { b: number };
}>();
</script>`);
		const schemas = Object.fromEntries(props.map(prop => [prop.name, prop.schema]));

		assert.ok(typeof schemas.size === 'object' && schemas.size.kind === 'enum');
		assert.deepStrictEqual(schemas.size.schema, ['"sm"', '"lg"', 'string & {}']);
		assert.strictEqual(schemas.id, 'string & { __brand: "id"; }');
		assert.strictEqual(schemas.count, 'number & {}');
		assert.ok(typeof schemas.item === 'object' && schemas.item.kind === 'object');
		assert.deepStrictEqual(Object.keys(schemas.item.schema!), ['a', 'b']);
	});

	test('Options API', () => {
		const { defaults } = getMeta(`<script lang="ts">
export default {
	props: { __id: { type: String, default: 'opt' } },
};
</script>`);

		assert.deepStrictEqual(defaults, { __id: "'opt'" });
	});
});

// the snapshots these assertions replace printed every function as `[Function]`: compare the same way
function markFunctions(value: unknown): unknown {
	if (typeof value === 'function') {
		return '[Function]';
	}
	if (Array.isArray(value)) {
		return value.map(markFunctions);
	}
	if (value && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, markFunctions(v)]));
	}
	return value;
}
