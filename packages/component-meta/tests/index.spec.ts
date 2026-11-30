import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, test } from 'vitest';
import { type ComponentMetaChecker, createChecker, createCheckerByJson, type MetaCheckerOptions, TypeMeta } from '..';

const worker = (checker: ComponentMetaChecker, withTsconfig: boolean) =>
	describe(`vue-component-meta ${withTsconfig ? 'w/ tsconfig' : 'w/o tsconfig'}`, () => {
		test('empty-component', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/empty-component/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.props.map(prop => prop.name)).toMatchInlineSnapshot(`
				[
				  "key",
				  "ref",
				  "ref_for",
				  "ref_key",
				  "onVue:beforeMount",
				  "onVue:mounted",
				  "onVue:beforeUpdate",
				  "onVue:updated",
				  "onVue:beforeUnmount",
				  "onVue:unmounted",
				  "class",
				  "style",
				]
			`);
			expect(meta.props.filter(prop => !prop.global)).toEqual([]);
		});

		test('reference-type-model', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-model/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const modelValue = meta.props.find(prop => prop.name === 'modelValue');
			const onUpdateModelValue = meta.events.find(event => event.name === 'update:modelValue');

			expect(modelValue).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "required number modelValue",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "modelValue",
				  "rawType": undefined,
				  "required": true,
				  "schema": "number",
				  "tags": [],
				  "type": "number",
				}
			`);
			expect(onUpdateModelValue).toBeDefined();

			const foo = meta.props.find(prop => prop.name === 'foo');
			const onUpdateFoo = meta.events.find(event => event.name === 'update:foo');

			expect(foo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "false",
				  "description": "optional boolean foo with default false",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "foo",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "false",
				      "true",
				    ],
				    "type": "boolean | undefined",
				  },
				  "tags": [],
				  "type": "boolean | undefined",
				}
			`);
			expect(onUpdateFoo).toBeDefined();

			const bar = meta.props.find(prop => prop.name === 'bar');
			const barModifiers = meta.props.find(prop => prop.name === 'barModifiers');
			const onUpdateBaz = meta.events.find(event => event.name === 'update:bar');

			expect(bar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "optional string bar with lazy and trim modifiers",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "bar",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);
			if (withTsconfig) {
				expect(barModifiers).toMatchInlineSnapshot(`
					{
					  "declarations": [],
					  "default": undefined,
					  "description": "",
					  "getDeclarations": [Function],
					  "getTypeObject": [Function],
					  "global": false,
					  "name": "barModifiers",
					  "rawType": undefined,
					  "required": false,
					  "schema": {
					    "kind": "enum",
					    "schema": [
					      "undefined",
					      "Partial<Record<"lazy" | "trim", true>>",
					    ],
					    "type": "Partial<Record<"lazy" | "trim", true>> | undefined",
					  },
					  "tags": [],
					  "type": "Partial<Record<"lazy" | "trim", true>> | undefined",
					}
				`);
			}
			else {
				expect(barModifiers).toMatchInlineSnapshot(`
					{
					  "declarations": [],
					  "default": undefined,
					  "description": "",
					  "getDeclarations": [Function],
					  "getTypeObject": [Function],
					  "global": false,
					  "name": "barModifiers",
					  "rawType": undefined,
					  "required": false,
					  "schema": {
					    "kind": "enum",
					    "schema": [
					      "undefined",
					      "Partial<Record<"trim" | "lazy", true>>",
					    ],
					    "type": "Partial<Record<"trim" | "lazy", true>> | undefined",
					  },
					  "tags": [],
					  "type": "Partial<Record<"trim" | "lazy", true>> | undefined",
					}
				`);
			}
			expect(onUpdateBaz).toBeDefined();
		});

		test('reference-type-props', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-props/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const foo = meta.props.find(prop => prop.name === 'foo');
			expect(foo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "string foo",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "foo",
				  "rawType": undefined,
				  "required": true,
				  "schema": "string",
				  "tags": [
				    {
				      "name": "default",
				      "text": ""rounded"",
				    },
				    {
				      "name": "since",
				      "text": "v1.0.0",
				    },
				    {
				      "name": "see",
				      "text": "https://vuejs.org/",
				    },
				    {
				      "name": "example",
				      "text": "\`\`\`vue
				<template>
				  <component foo="straight" />
				</template>
				\`\`\`",
				    },
				  ],
				  "type": "string",
				}
			`);

			const bar = meta.props.find(prop => prop.name === 'bar');
			expect(bar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "1",
				  "description": "optional number bar",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "bar",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "number",
				    ],
				    "type": "number | undefined",
				  },
				  "tags": [],
				  "type": "number | undefined",
				}
			`);

			const baz = meta.props.find(prop => prop.name === 'baz');
			expect(baz).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "["foo", "bar"]",
				  "description": "string array baz",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "baz",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      {
				        "kind": "array",
				        "schema": [
				          "string",
				        ],
				        "type": "string[]",
				      },
				    ],
				    "type": "string[] | undefined",
				  },
				  "tags": [],
				  "type": "string[] | undefined",
				}
			`);

			const union = meta.props.find(prop => prop.name === 'union');
			expect(union).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "required union type",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "union",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "string",
				      "number",
				    ],
				    "type": "string | number",
				  },
				  "tags": [],
				  "type": "string | number",
				}
			`);

			const unionOptional = meta.props.find(prop => prop.name === 'unionOptional');
			expect(unionOptional).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "optional union type",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "unionOptional",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				      "number",
				    ],
				    "type": "string | number | undefined",
				  },
				  "tags": [],
				  "type": "string | number | undefined",
				}
			`);

			const nested = meta.props.find(prop => prop.name === 'nested');
			expect(nested).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "required nested object",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "nested",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "object",
				    "schema": {
				      "nestedProp": {
				        "declarations": [],
				        "default": undefined,
				        "description": "nested prop documentation",
				        "getDeclarations": [Function],
				        "getTypeObject": [Function],
				        "global": false,
				        "name": "nestedProp",
				        "rawType": undefined,
				        "required": true,
				        "schema": "string",
				        "tags": [],
				        "type": "string",
				      },
				    },
				    "type": "MyNestedProps",
				  },
				  "tags": [],
				  "type": "MyNestedProps",
				}
			`);

			const nestedIntersection = meta.props.find(prop => prop.name === 'nestedIntersection');
			expect(nestedIntersection).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "required nested object with intersection",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "nestedIntersection",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "object",
				    "schema": {
				      "additionalProp": {
				        "declarations": [],
				        "default": undefined,
				        "description": "required additional property",
				        "getDeclarations": [Function],
				        "getTypeObject": [Function],
				        "global": false,
				        "name": "additionalProp",
				        "rawType": undefined,
				        "required": true,
				        "schema": "string",
				        "tags": [],
				        "type": "string",
				      },
				      "nestedProp": {
				        "declarations": [],
				        "default": undefined,
				        "description": "nested prop documentation",
				        "getDeclarations": [Function],
				        "getTypeObject": [Function],
				        "global": false,
				        "name": "nestedProp",
				        "rawType": undefined,
				        "required": true,
				        "schema": "string",
				        "tags": [],
				        "type": "string",
				      },
				    },
				    "type": "MyNestedProps & { additionalProp: string; }",
				  },
				  "tags": [],
				  "type": "MyNestedProps & { additionalProp: string; }",
				}
			`);

			const nestedOptional = meta.props.find(prop => prop.name === 'nestedOptional');
			if (withTsconfig) {
				expect(nestedOptional).toMatchInlineSnapshot(`
					{
					  "declarations": [],
					  "default": undefined,
					  "description": "optional nested object",
					  "getDeclarations": [Function],
					  "getTypeObject": [Function],
					  "global": false,
					  "name": "nestedOptional",
					  "rawType": undefined,
					  "required": false,
					  "schema": {
					    "kind": "enum",
					    "schema": [
					      "undefined",
					      "MyIgnoredNestedProps",
					      {
					        "kind": "object",
					        "schema": {
					          "nestedProp": {
					            "declarations": [],
					            "default": undefined,
					            "description": "nested prop documentation",
					            "getDeclarations": [Function],
					            "getTypeObject": [Function],
					            "global": false,
					            "name": "nestedProp",
					            "rawType": undefined,
					            "required": true,
					            "schema": "string",
					            "tags": [],
					            "type": "string",
					          },
					        },
					        "type": "MyNestedProps",
					      },
					    ],
					    "type": "MyIgnoredNestedProps | MyNestedProps | undefined",
					  },
					  "tags": [],
					  "type": "MyIgnoredNestedProps | MyNestedProps | undefined",
					}
				`);
			}
			else {
				expect(nestedOptional).toMatchInlineSnapshot(`
					{
					  "declarations": [],
					  "default": undefined,
					  "description": "optional nested object",
					  "getDeclarations": [Function],
					  "getTypeObject": [Function],
					  "global": false,
					  "name": "nestedOptional",
					  "rawType": undefined,
					  "required": false,
					  "schema": {
					    "kind": "enum",
					    "schema": [
					      "undefined",
					      {
					        "kind": "object",
					        "schema": {
					          "nestedProp": {
					            "declarations": [],
					            "default": undefined,
					            "description": "nested prop documentation",
					            "getDeclarations": [Function],
					            "getTypeObject": [Function],
					            "global": false,
					            "name": "nestedProp",
					            "rawType": undefined,
					            "required": true,
					            "schema": "string",
					            "tags": [],
					            "type": "string",
					          },
					        },
					        "type": "MyNestedProps",
					      },
					      "MyIgnoredNestedProps",
					    ],
					    "type": "MyNestedProps | MyIgnoredNestedProps | undefined",
					  },
					  "tags": [],
					  "type": "MyNestedProps | MyIgnoredNestedProps | undefined",
					}
				`);
			}

			const array = meta.props.find(prop => prop.name === 'array');
			expect(array).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "required array object",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "array",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "array",
				    "schema": [
				      {
				        "kind": "object",
				        "schema": {
				          "nestedProp": {
				            "declarations": [],
				            "default": undefined,
				            "description": "nested prop documentation",
				            "getDeclarations": [Function],
				            "getTypeObject": [Function],
				            "global": false,
				            "name": "nestedProp",
				            "rawType": undefined,
				            "required": true,
				            "schema": "string",
				            "tags": [],
				            "type": "string",
				          },
				        },
				        "type": "MyNestedProps",
				      },
				    ],
				    "type": "MyNestedProps[]",
				  },
				  "tags": [],
				  "type": "MyNestedProps[]",
				}
			`);

			const arrayOptional = meta.props.find(prop => prop.name === 'arrayOptional');
			expect(arrayOptional).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "optional array object",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "arrayOptional",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      {
				        "kind": "array",
				        "schema": [
				          {
				            "kind": "object",
				            "schema": {
				              "nestedProp": {
				                "declarations": [],
				                "default": undefined,
				                "description": "nested prop documentation",
				                "getDeclarations": [Function],
				                "getTypeObject": [Function],
				                "global": false,
				                "name": "nestedProp",
				                "rawType": undefined,
				                "required": true,
				                "schema": "string",
				                "tags": [],
				                "type": "string",
				              },
				            },
				            "type": "MyNestedProps",
				          },
				        ],
				        "type": "MyNestedProps[]",
				      },
				    ],
				    "type": "MyNestedProps[] | undefined",
				  },
				  "tags": [],
				  "type": "MyNestedProps[] | undefined",
				}
			`);

			const enumValue = meta.props.find(prop => prop.name === 'enumValue');
			expect(enumValue).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "enum value",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "enumValue",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      {
				        "kind": "literal",
				        "type": "MyEnum.Small",
				        "value": "0",
				      },
				      {
				        "kind": "literal",
				        "type": "MyEnum.Medium",
				        "value": "1",
				      },
				      {
				        "kind": "literal",
				        "type": "MyEnum.Large",
				        "value": "2",
				      },
				    ],
				    "type": "MyEnum",
				  },
				  "tags": [],
				  "type": "MyEnum",
				}
			`);

			const stringEnumValue = meta.props.find(prop => prop.name === 'stringEnumValue');
			expect(stringEnumValue).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "string enum value",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "stringEnumValue",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      {
				        "kind": "literal",
				        "type": "MyStringEnum.Small",
				        "value": ""small"",
				      },
				      {
				        "kind": "literal",
				        "type": "MyStringEnum.Medium",
				        "value": ""medium"",
				      },
				      {
				        "kind": "literal",
				        "type": "MyStringEnum.Large",
				        "value": ""large"",
				      },
				    ],
				    "type": "MyStringEnum",
				  },
				  "tags": [],
				  "type": "MyStringEnum",
				}
			`);

			const namespaceType = meta.props.find(prop => prop.name === 'namespaceType');
			expect(namespaceType).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "namespace type",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "namespaceType",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "object",
				    "schema": {},
				    "type": "MyNamespace.MyType",
				  },
				  "tags": [],
				  "type": "MyNamespace.MyType",
				}
			`);

			const literalFromContext = meta.props.find(prop => prop.name === 'literalFromContext');
			if (withTsconfig) {
				expect(literalFromContext).toMatchInlineSnapshot(`
					{
					  "declarations": [],
					  "default": undefined,
					  "description": "literal type alias that require context",
					  "getDeclarations": [Function],
					  "getTypeObject": [Function],
					  "global": false,
					  "name": "literalFromContext",
					  "rawType": undefined,
					  "required": true,
					  "schema": {
					    "kind": "enum",
					    "schema": [
					      ""Addons"",
					      ""Content"",
					      ""Display"",
					      ""Forms"",
					      ""Interaction"",
					      ""Uncategorized"",
					    ],
					    "type": ""Addons" | "Content" | "Display" | "Forms" | "Interaction" | "Uncategorized"",
					  },
					  "tags": [],
					  "type": ""Addons" | "Content" | "Display" | "Forms" | "Interaction" | "Uncategorized"",
					}
				`);
			}
			else {
				expect(literalFromContext).toMatchInlineSnapshot(`
					{
					  "declarations": [],
					  "default": undefined,
					  "description": "literal type alias that require context",
					  "getDeclarations": [Function],
					  "getTypeObject": [Function],
					  "global": false,
					  "name": "literalFromContext",
					  "rawType": undefined,
					  "required": true,
					  "schema": {
					    "kind": "enum",
					    "schema": [
					      ""Uncategorized"",
					      ""Content"",
					      ""Interaction"",
					      ""Display"",
					      ""Forms"",
					      ""Addons"",
					    ],
					    "type": ""Uncategorized" | "Content" | "Interaction" | "Display" | "Forms" | "Addons"",
					  },
					  "tags": [],
					  "type": ""Uncategorized" | "Content" | "Interaction" | "Display" | "Forms" | "Addons"",
					}
				`);
			}

			const inlined = meta.props.find(prop => prop.name === 'inlined');
			expect(inlined).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "inlined",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "object",
				    "schema": {
				      "foo": {
				        "declarations": [],
				        "default": undefined,
				        "description": "",
				        "getDeclarations": [Function],
				        "getTypeObject": [Function],
				        "global": false,
				        "name": "foo",
				        "rawType": undefined,
				        "required": true,
				        "schema": "string",
				        "tags": [],
				        "type": "string",
				      },
				    },
				    "type": "{ foo: string; }",
				  },
				  "tags": [],
				  "type": "{ foo: string; }",
				}
			`);

			const recursive = meta.props.find(prop => prop.name === 'recursive');
			expect(recursive).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "recursive",
				  "rawType": undefined,
				  "required": true,
				  "schema": {
				    "kind": "object",
				    "schema": {
				      "recursive": {
				        "declarations": [],
				        "default": undefined,
				        "description": "",
				        "getDeclarations": [Function],
				        "getTypeObject": [Function],
				        "global": false,
				        "name": "recursive",
				        "rawType": undefined,
				        "required": true,
				        "schema": "MyNestedRecursiveProps",
				        "tags": [],
				        "type": "MyNestedRecursiveProps",
				      },
				    },
				    "type": "MyNestedRecursiveProps",
				  },
				  "tags": [],
				  "type": "MyNestedRecursiveProps",
				}
			`);
		});

		test('reference-type-props-destructured', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-destructure.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const text = meta.props.find(prop => prop.name === 'text');
			expect(text?.default).toEqual('"foobar"');
		});

		test('reference-type-props-block-default', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-block-default.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.props.find(prop => prop.name === 'expression')?.default).toEqual('[1]');
			expect(meta.props.find(prop => prop.name === 'returned')?.default).toEqual('[2]');
			expect(meta.props.find(prop => prop.name === 'statements')?.default).toEqual(
				'() => {\n    const value = [3];\n    return value;\n}',
			);
		});

		test('reference-type-props-quoted-default', () => {
			const getProps = (file: string) =>
				checker.getComponentMeta(path.resolve(__dirname, '../../../test-workspace/component-meta', file)).props;

			const destructured = getProps('reference-type-props/component-destructure-quoted.vue');
			expect(destructured.find(prop => prop.name === 'foo')?.default).toEqual('1');
			expect(destructured.find(prop => prop.name === 'foo-bar')?.default).toEqual('[2]');
			expect(
				getProps('reference-type-props/component-quoted-default.vue').find(prop => prop.name === 'foo-bar')?.default,
			)
				.toEqual('1');
		});

		test('reference-type-props-non-ascii-default', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-non-ascii.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const label = meta.props.find(prop => prop.name === 'label');
			expect(label?.default).toEqual('"こんにちは"');
		});

		test('reference-type-props-js', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-js.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const foo = meta.props.find(prop => prop.name === 'foo');
			expect(foo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "foo",
				  "rawType": undefined,
				  "required": true,
				  "schema": "string",
				  "tags": [],
				  "type": "string",
				}
			`);

			const bar = meta.props.find(prop => prop.name === 'bar');
			expect(bar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "'BAR'",
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "bar",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const baz = meta.props.find(prop => prop.name === 'baz');
			expect(baz).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "baz",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const xfoo = meta.props.find(prop => prop.name === 'xfoo');
			expect(xfoo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "xfoo",
				  "rawType": undefined,
				  "required": true,
				  "schema": "string",
				  "tags": [],
				  "type": "string",
				}
			`);

			const xbar = meta.props.find(prop => prop.name === 'xbar');
			expect(xbar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "xbar",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const xbaz = meta.props.find(prop => prop.name === 'xbaz');
			expect(xbaz).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "xbaz",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);
		});

		test('reference-type-props-js-setup', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-props/component-js-setup.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const foo = meta.props.find(prop => prop.name === 'foo');
			expect(foo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "foo",
				  "rawType": undefined,
				  "required": true,
				  "schema": "string",
				  "tags": [],
				  "type": "string",
				}
			`);

			const bar = meta.props.find(prop => prop.name === 'bar');
			expect(bar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "'BAR'",
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "bar",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const baz = meta.props.find(prop => prop.name === 'baz');
			expect(baz).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "baz",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const xfoo = meta.props.find(prop => prop.name === 'xfoo');
			expect(xfoo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "xfoo",
				  "rawType": undefined,
				  "required": true,
				  "schema": "string",
				  "tags": [],
				  "type": "string",
				}
			`);

			const xbar = meta.props.find(prop => prop.name === 'xbar');
			expect(xbar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "xbar",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const xbaz = meta.props.find(prop => prop.name === 'xbaz');
			expect(xbaz).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": undefined,
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "xbaz",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [],
				  "type": "string | undefined",
				}
			`);

			const hello = meta.props.find(prop => prop.name === 'hello');
			expect(hello).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "'Hello'",
				  "description": "The hello property.",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "hello",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				    ],
				    "type": "string | undefined",
				  },
				  "tags": [
				    {
				      "name": "since",
				      "text": "v1.0.0",
				    },
				  ],
				  "type": "string | undefined",
				}
			`);

			const numberOrStringProp = meta.props.find(prop => prop.name === 'numberOrStringProp');
			expect(numberOrStringProp).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "42",
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "numberOrStringProp",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "string",
				      "number",
				    ],
				    "type": "string | number | undefined",
				  },
				  "tags": [],
				  "type": "string | number | undefined",
				}
			`);

			const arrayProps = meta.props.find(prop => prop.name === 'arrayProps');
			expect(arrayProps).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "[42, 43, 44]",
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "arrayProps",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      {
				        "kind": "array",
				        "schema": [
				          "unknown",
				        ],
				        "type": "unknown[]",
				      },
				    ],
				    "type": "unknown[] | undefined",
				  },
				  "tags": [],
				  "type": "unknown[] | undefined",
				}
			`);
		});

		test('reference-type-events', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-events/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const onFoo = meta.events.find(event => event.name === 'foo');
			expect(onFoo).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "foo",
				  "rawType": undefined,
				  "schema": [
				    {
				      "kind": "enum",
				      "schema": [
				        "undefined",
				        {
				          "kind": "object",
				          "schema": {
				            "foo": {
				              "declarations": [],
				              "default": undefined,
				              "description": "",
				              "getDeclarations": [Function],
				              "getTypeObject": [Function],
				              "global": false,
				              "name": "foo",
				              "rawType": undefined,
				              "required": true,
				              "schema": "string",
				              "tags": [],
				              "type": "string",
				            },
				          },
				          "type": "{ foo: string; }",
				        },
				      ],
				      "type": "{ foo: string; } | undefined",
				    },
				  ],
				  "signature": "(event: "foo", data?: { foo: string; } | undefined): void",
				  "tags": [],
				  "type": "[data?: { foo: string; } | undefined]",
				}
			`);

			const onBar = meta.events.find(event => event.name === 'bar');
			expect(onBar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "bar",
				  "rawType": undefined,
				  "schema": [
				    {
				      "kind": "object",
				      "schema": {
				        "arg1": {
				          "declarations": [],
				          "default": undefined,
				          "description": "",
				          "getDeclarations": [Function],
				          "getTypeObject": [Function],
				          "global": false,
				          "name": "arg1",
				          "rawType": undefined,
				          "required": true,
				          "schema": "number",
				          "tags": [],
				          "type": "number",
				        },
				        "arg2": {
				          "declarations": [],
				          "default": undefined,
				          "description": "",
				          "getDeclarations": [Function],
				          "getTypeObject": [Function],
				          "global": false,
				          "name": "arg2",
				          "rawType": undefined,
				          "required": false,
				          "schema": "any",
				          "tags": [],
				          "type": "any",
				        },
				      },
				      "type": "{ arg1: number; arg2?: any; }",
				    },
				  ],
				  "signature": "(event: "bar", value: { arg1: number; arg2?: any; }): void",
				  "tags": [],
				  "type": "[value: { arg1: number; arg2?: any; }]",
				}
			`);

			const onBaz = meta.events.find(event => event.name === 'baz');
			expect(onBaz).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "baz",
				  "rawType": undefined,
				  "schema": [],
				  "signature": "(event: "baz"): void",
				  "tags": [],
				  "type": "[]",
				}
			`);
		});

		test('reference-type-events w/ generic', () => {
			const componentPath = path.resolve(__dirname, '../../../test-workspace/component-meta/generic/component.vue');
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Function);

			const onBar = meta.events.find(event => event.name === 'bar');
			expect(onBar).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "bar",
				  "rawType": undefined,
				  "schema": [
				    "number",
				  ],
				  "signature": "(e: "bar", data: number): void",
				  "tags": [],
				  "type": "[number]",
				}
			`);
		});

		test('reference-type-slots', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-slots/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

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

			expect(a).toBeDefined();
			expect(b).toBeDefined();
			expect(c).toBeDefined();
			expect(d).toBeDefined();
		});

		test('reference-type-slots w/ defineSlots', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-slots/component-define-slots.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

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

			expect(a).toBeDefined();
			expect(b).toBeDefined();
			expect(c).toBeDefined();
			expect(d).toBeDefined();

			expect(c).toStrictEqual(expect.objectContaining(
				{
					description: 'Slot with tags',
					tags: [
						{
							name: 'deprecated',
							text: 'do not use',
						},
					],
				},
			));
		});

		test('reference-type-slots w/ generic', () => {
			const componentPath = path.resolve(__dirname, '../../../test-workspace/component-meta/generic/component.vue');
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Function);

			expect(meta.slots.find(slot =>
				slot.name === 'default'
				&& slot.type === '{ foo: number; }'
			)).toBeDefined();
		});

		test('reference-type-exposed', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-exposed/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const counter = meta.exposed.find(exposed => exposed.name === 'counter');
			const oldCounter = meta.exposed.find(exposed => exposed.name === 'oldCounter');

			expect(counter).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "a counter string",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "counter",
				  "rawType": undefined,
				  "schema": "string",
				  "tags": [],
				  "type": "string",
				}
			`);
			expect(oldCounter).toStrictEqual(expect.objectContaining(
				{
					description: 'an oldCounter string',
					tags: [
						{
							name: 'deprecated',
							text: 'use counter instead',
						},
					],
				},
			));
			expect(meta.exposed.find(({ name }) => ['label', 'click', 'default'].includes(name))).toBeUndefined();
			expect(meta.props.find(({ name }) => name === 'label')).toBeDefined();
			expect(meta.events.find(({ name }) => name === 'click')).toBeDefined();
			expect(meta.slots.find(({ name }) => name === 'default')).toBeDefined();
		});

		test('options-api expose array', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/reference-type-exposed/component-options-api.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);
			expect(meta.exposed.map(({ name }) => name)).toStrictEqual(expect.arrayContaining(['increment', 'reset']));

			const reset = meta.exposed.find(exposed => exposed.name === 'reset');

			expect(reset).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "Resets the counter to zero",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "reset",
				  "rawType": undefined,
				  "schema": {
				    "kind": "event",
				    "schema": undefined,
				    "type": "(): void",
				  },
				  "tags": [],
				  "type": "() => void",
				}
			`);
		});

		test('component with both props and events', () => {
			const componentPath = path.resolve(__dirname, '../../../test-workspace/component-meta/#5546/main.vue');
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			// Nothing special about this prop
			expect(meta.props.find(prop => prop.name === 'title')).toBeDefined();
			// Event
			expect(meta.props.find(prop => prop.name === 'onClose')).toBeUndefined();
			expect(meta.events.find(event => event.name === 'close')).toBeDefined();
			// Prop that starts with `on`
			expect(meta.props.find(prop => prop.name === 'onCompleted')).toBeDefined();
		});

		test('non-component', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/non-component/component.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Unknown);
		});

		test('ts-component', () => {
			const componentPath = path.resolve(__dirname, '../../../test-workspace/component-meta/ts-component/component.ts');
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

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

			expect(a).toBeDefined();
			expect(b).toBeDefined();
		});

		test('ts-component.tsx', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/ts-component/component-tsx.tsx',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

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

			expect(a).toBeDefined();
			expect(b).toBeDefined();
		});

		test('ts-named-exports', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/ts-named-export/component.ts',
			);

			const exportNames = checker.getExportNames(componentPath);
			expect(exportNames).toEqual(['Foo', 'Bar']);

			const Foo = checker.getComponentMeta(componentPath, 'Foo');
			const Bar = checker.getComponentMeta(componentPath, 'Bar');

			expect(Foo.type).toEqual(TypeMeta.Class);
			expect(Bar.type).toEqual(TypeMeta.Class);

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

			expect(a).toBeDefined();
			expect(b).toBeDefined();
		});

		test('options-api', () => {
			const componentPath = path.resolve(__dirname, '../../../test-workspace/component-meta/options-api/component.ts');
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);

			const submitEvent = meta.events.find(evt => evt.name === 'submit');
			expect(submitEvent).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "description": "",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "name": "submit",
				  "rawType": undefined,
				  "schema": [
				    {
				      "kind": "object",
				      "schema": {
				        "email": {
				          "declarations": [],
				          "default": undefined,
				          "description": "email of user",
				          "getDeclarations": [Function],
				          "getTypeObject": [Function],
				          "global": false,
				          "name": "email",
				          "rawType": undefined,
				          "required": true,
				          "schema": "string",
				          "tags": [],
				          "type": "string",
				        },
				        "password": {
				          "declarations": [],
				          "default": undefined,
				          "description": "password of same user",
				          "getDeclarations": [Function],
				          "getTypeObject": [Function],
				          "global": false,
				          "name": "password",
				          "rawType": undefined,
				          "required": true,
				          "schema": "string",
				          "tags": [],
				          "type": "string",
				        },
				      },
				      "type": "SubmitPayload",
				    },
				  ],
				  "signature": "(event: "submit", args_0: SubmitPayload): void",
				  "tags": [],
				  "type": "[SubmitPayload]",
				}
			`);

			const propNumberDefault = meta.props.find(prop => prop.name === 'numberDefault');
			expect(propNumberDefault).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "42",
				  "description": "Default number",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "numberDefault",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "number",
				    ],
				    "type": "number | undefined",
				  },
				  "tags": [],
				  "type": "number | undefined",
				}
			`);

			const propObjectDefault = meta.props.find(prop => prop.name === 'objectDefault');
			expect(propObjectDefault).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "{
				    foo: 'bar',
				}",
				  "description": "Default function Object",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "objectDefault",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      "Record<string, any>",
				    ],
				    "type": "Record<string, any> | undefined",
				  },
				  "tags": [],
				  "type": "Record<string, any> | undefined",
				}
			`);

			const propArrayDefault = meta.props.find(prop => prop.name === 'arrayDefault');
			expect(propArrayDefault).toMatchInlineSnapshot(`
				{
				  "declarations": [],
				  "default": "[1, 2, 3]",
				  "description": "Default function Array",
				  "getDeclarations": [Function],
				  "getTypeObject": [Function],
				  "global": false,
				  "name": "arrayDefault",
				  "rawType": undefined,
				  "required": false,
				  "schema": {
				    "kind": "enum",
				    "schema": [
				      "undefined",
				      {
				        "kind": "array",
				        "schema": [
				          "unknown",
				        ],
				        "type": "unknown[]",
				      },
				    ],
				    "type": "unknown[] | undefined",
				  },
				  "tags": [],
				  "type": "unknown[] | undefined",
				}
			`);
		});

		test('js-component (script setup)', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/js-component/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);
			expect(
				meta.props.filter(prop => !prop.global).map(prop => [prop.name, prop.type, prop.required]),
			).toEqual([
				['bar', 'number | undefined', false],
				['foo', 'string', true],
			]);
			expect(meta.slots.map(slot => [slot.name, slot.type])).toEqual([['header', '{ count: number; }']]);
		});

		test('js-component (options api)', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/js-component/component-options.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.type).toEqual(TypeMeta.Class);
			expect(
				meta.props.filter(prop => !prop.global).map(prop => [prop.name, prop.type, prop.required]),
			).toEqual([
				['foo', 'string', true],
			]);
			expect(meta.events.map(event => event.name)).toEqual(['change']);
		});

		test('component-name-description (vue)', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/component-name-description/component.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.name).toBe('MyComponent');
			expect(meta.description).toBe('My awesome component description');
			expect(meta.type).toEqual(TypeMeta.Class);
		});

		test('component-name-description (ts)', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/component-name-description/component-ts.ts',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.name).toBe('TsComponent');
			expect(meta.description).toBe('TypeScript component with description');
			expect(meta.type).toEqual(TypeMeta.Class);
		});

		test('component-no-name (vue)', () => {
			const componentPath = path.resolve(
				__dirname,
				'../../../test-workspace/component-meta/component-name-description/component-no-name.vue',
			);
			const meta = checker.getComponentMeta(componentPath);

			expect(meta.name).toBeUndefined();
			expect(meta.description).toBeUndefined();
			expect(meta.type).toEqual(TypeMeta.Class);
		});
	});

const checkerOptions: MetaCheckerOptions = {
	schema: { ignore: ['MyIgnoredNestedProps'] },
	printer: { newLine: 1 },
};
const tsconfigChecker = createChecker(
	path.resolve(__dirname, '../../../test-workspace/component-meta/tsconfig.json'),
	checkerOptions,
);
const noTsConfigChecker = createCheckerByJson(
	path.resolve(__dirname, '../../../test-workspace/component-meta'),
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

describe('project scope', () => {
	const scopedChecker = createCheckerByJson(
		path.resolve(__dirname, '../../../test-workspace/component-meta'),
		{
			'extends': '../tsconfig.base.json',
			'include': [
				'empty-component/**/*',
			],
		},
		checkerOptions,
	);
	const outsidePath = path.resolve(
		__dirname,
		'../../../test-workspace/component-meta/reference-type-props/component.vue',
	);

	test('component outside the project', () => {
		expect(() => scopedChecker.getExportNames(outsidePath)).toThrow();
		expect(() => scopedChecker.getComponentMeta(outsidePath)).toThrow();
	});

	test('component outside the project (program unchanged)', () => {
		const before = scopedChecker.getProgram()!.getRootFileNames();

		expect(() => scopedChecker.getExportNames(outsidePath)).toThrow();
		expect(scopedChecker.getProgram()!.getRootFileNames()).toEqual(before);
	});

	test('component outside the project w/ updateFile', () => {
		scopedChecker.updateFile(outsidePath, fs.readFileSync(outsidePath, 'utf8'));

		expect(scopedChecker.getExportNames(outsidePath)).toContain('default');
	});
});

describe('checker deleteFile', () => {
	const rootDir = path.resolve(__dirname, '../../../test-workspace/component-meta');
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
		expect(propNames(consumerPath)).toContain('foo');

		checker.deleteFile(depPath);

		expect(propNames(consumerPath)).not.toContain('foo');

		checker.deleteFile(consumerPath);

		expect(() => checker.getComponentMeta(consumerPath)).toThrow();
	});
});
