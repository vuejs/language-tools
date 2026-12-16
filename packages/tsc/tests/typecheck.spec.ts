import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { runTsc } from './utils.ts';

test(`vue-tsc`, () => {
	const dirPath = path.resolve(import.meta.dirname, '..', '..', '..', 'test-workspace', 'tsc');
	const tests = fs.readdirSync(dirPath)
		.filter(dir => fs.existsSync(path.resolve(dirPath, dir, 'tsconfig.json')));

	fs.writeFileSync(
		path.resolve(import.meta.dirname, '../../../test-workspace/tsc/tsconfig.json'),
		JSON.stringify(
			{
				include: [],
				references: tests.map(testDir => ({ path: `./${testDir}/tsconfig.json` })),
			},
			undefined,
			'\t',
		) + '\n',
	);

	assert.deepStrictEqual(runTsc('tsc').output.sort(), [
		'test-workspace/tsc/_failed_#3632/both.vue(3,1): error TS1109: Expression expected.',
		'test-workspace/tsc/_failed_#3632/both.vue(7,1): error TS1109: Expression expected.',
		'test-workspace/tsc/_failed_#3632/script.vue(3,1): error TS1109: Expression expected.',
		'test-workspace/tsc/_failed_#3632/scriptSetup.vue(3,1): error TS1109: Expression expected.',
		"test-workspace/tsc/_failed_#4569/main.vue(1,33): error TS4025: Exported variable '__VLS_export' has or is using private name 'Props'.",
		"test-workspace/tsc/_failed_#5071/withScript.vue(1,19): error TS1005: ';' expected.",
		"test-workspace/tsc/_failed_#5071/withoutScript.vue(2,26): error TS1005: ';' expected.",
		'test-workspace/tsc/_failed_#5823/main.vue(6,13): error TS1109: Expression expected.',
		`test-workspace/tsc/_failed_#6456/main.vue(1,1): error TS1360: Type '"[Vue] Failed to generate the virtual code: The template does not write the tag 'component' of the element at 1.7976931348623157e+308."' does not satisfy the expected type 'never'.`,
		"test-workspace/tsc/_failed_cssModuleDuplicate/bare.vue(1,8): error TS2300: Duplicate identifier '$style'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/bare.vue(5,8): error TS2300: Duplicate identifier '$style'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/bare.vue(5,8): error TS2717: Subsequent property declarations must have the same type.  Property '$style' must be of type 'Record<string, string> & { a: string; }', but here has type 'Record<string, string> & { b: string; }'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/empty.vue(1,8): error TS2300: Duplicate identifier '$style'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/empty.vue(5,8): error TS2300: Duplicate identifier '$style'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/empty.vue(5,8): error TS2717: Subsequent property declarations must have the same type.  Property '$style' must be of type 'Record<string, string> & { a: string; }', but here has type 'Record<string, string> & { b: string; }'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/kebab.vue(1,16): error TS2300: Duplicate identifier ''a-b''.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/kebab.vue(5,16): error TS2300: Duplicate identifier ''a-b''.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/kebab.vue(5,16): error TS2717: Subsequent property declarations must have the same type.  Property ''a-b'' must be of type 'Record<string, string> & { a: string; }', but here has type 'Record<string, string> & { b: string; }'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/named.vue(1,16): error TS2300: Duplicate identifier 'foo'.",
		"test-workspace/tsc/_failed_cssModuleDuplicate/named.vue(5,16): error TS2300: Duplicate identifier 'foo'.",
		"test-workspace/tsc/_failed_directive_arity/main.vue(10,17): error TS2322: Type 'string' is not assignable to type 'number'.",
		'test-workspace/tsc/_failed_directive_arity/main.vue(11,16): error TS2353: Object literal may only specify known properties, and \'unknown\' does not exist in type \'Partial<Record<"attr" | "prop", boolean>>\'.',
		"test-workspace/tsc/_failed_directive_generic/main.vue(20,18): error TS2322: Type '(_a: string) => void' is not assignable to type '(a: 1) => void'.",
		"test-workspace/tsc/_failed_directive_generic/main.vue(21,15): error TS2322: Type 'string' is not assignable to type 'number'.",
		"test-workspace/tsc/_failed_directive_generic/main.vue(21,20): error TS2322: Type '(_a: string) => void' is not assignable to type '(a: number) => void'.",
		"test-workspace/tsc/_failed_directive_generic/main.vue(22,22): error TS2322: Type '(_a: string) => void' is not assignable to type '(a: 1) => void'.",
		'test-workspace/tsc/_failed_directive_generic/main.vue(23,15): error TS2769: No overload matches this call.',
		"test-workspace/tsc/_failed_directive_generic/main.vue(24,21): error TS2322: Type 'string' is not assignable to type 'number'.",
		"test-workspace/tsc/_failed_directives/main.vue(14,6): error TS2339: Property 'notExist' does not exist on type 'ComponentPublicInstance<{}, {}, {}, {}, {}, {}, {}, {}, false, ComponentOptionsBase<any, any, any, any, any, any, any, any, any, {}, {}, string, {}, {}, {}, string, ComponentProvideOptions>, ... 4 more ..., any>'.",
		"test-workspace/tsc/_failed_directives/main.vue(17,2): error TS2578: Unused '@ts-expect-error' directive.",
		"test-workspace/tsc/_failed_directives/main.vue(20,2): error TS2578: Unused '@ts-expect-error' directive.",
		"test-workspace/tsc/_failed_directives/main.vue(9,6): error TS2339: Property 'notExist' does not exist on type 'ComponentPublicInstance<{}, {}, {}, {}, {}, {}, {}, {}, false, ComponentOptionsBase<any, any, any, any, any, any, any, any, any, {}, {}, string, {}, {}, {}, string, ComponentProvideOptions>, ... 4 more ..., any>'.",
		"test-workspace/tsc/_failed_fragment_props/main.vue(12,46): error TS2339: Property 'bar' does not exist on type '{ id: number; }'.",
		"test-workspace/tsc/_failed_fragment_props/main.vue(12,54): error TS2339: Property 'baz' does not exist on type '{ id: number; }'.",
		"test-workspace/tsc/_failed_fragment_props/main.vue(6,31): error TS2322: Type '{ id: number; }' is not assignable to type 'PropertyKey | undefined'.",
		"test-workspace/tsc/_failed_fragment_props/main.vue(9,32): error TS2353: Object literal may only specify known properties, and 'foo' does not exist in type 'HTMLAttributes & ReservedProps'.",
		"test-workspace/tsc/_failed_generic_syntax/unbalanced.vue(1,56): error TS1005: '>' expected.",
		'test-workspace/tsc/_failed_generic_syntax/unfinished.vue(1,46): error TS1110: Type expected.',
		'test-workspace/tsc/_failed_generic_syntax/unterminated.vue(1,46): error TS1002: Unterminated string literal.',
		"test-workspace/tsc/_failed_noPropertyAccessFromIndexSignature/unknownSlot.vue(6,14): error TS2339: Property 'footer' does not exist on type 'Readonly<__VLS_Slots> & __VLS_Slots'.",
		"test-workspace/tsc/_failed_noPropertyAccessFromIndexSignature_nonStrict/unknownSlot.vue(6,14): error TS2339: Property 'footer' does not exist on type 'Readonly<__VLS_Slots> & __VLS_Slots'.",
		"test-workspace/tsc/_failed_templateNarrowing/callback.vue(10,34): error TS2322: Type 'Promise<number>' is not assignable to type 'string'.",
		"test-workspace/tsc/_failed_templateNarrowing/callback.vue(9,22): error TS2322: Type 'number' is not assignable to type 'string'.",
		"test-workspace/tsc/_failed_templateNarrowing/main.vue(7,5): error TS18048: 'maybe.value' is possibly 'undefined'.",
		"test-workspace/tsc/_failed_unknownComponent/mixed.vue(16,10): error TS2322: Type 'number' is not assignable to type 'string'.",
		"test-workspace/tsc/_failed_unknownComponent/mixed.vue(17,19): error TS2353: Object literal may only specify known properties, and 'bar' does not exist in type '{ readonly foo: string; } & VNodeProps & AllowedComponentProps & ComponentCustomProps'.",
		"test-workspace/tsc/_failed_unknownComponent/permissive.vue(13,10): error TS2322: Type 'number' is not assignable to type 'string'.",
		"test-workspace/tsc/_failed_unknownComponent/permissive.vue(14,40): error TS2339: Property 'notExist' does not exist on type 'number'.",
		"test-workspace/tsc/_failed_unknownComponent/strict.vue(8,3): error TS2339: Property 'UnknownWidget' does not exist on type '{}'.",
		"test-workspace/tsc/_failed_unknownComponent/strict.vue(9,3): error TS2339: Property 'unknown-widget' does not exist on type '{}'.",
		"test-workspace/tsc/useTemplateRef-dynamic-arg/main.vue(3,7): error TS2464: A computed property name must be of type 'string', 'number', 'symbol', or 'any'.",
		"test-workspace/tsc/useTemplateRef-nullable/main.vue(3,5): error TS18047: 'foo.value' is possibly 'null'.",
		"test-workspace/tsc/useTemplateRef-nullable/main.vue(3,9): error TS2339: Property 'bar' does not exist on type 'HTMLInputElement'.",
		"test-workspace/tsc/withDotValue/main.vue(10,19): error TS2740: Type 'TemplateStringsArray' is missing the following properties from type 'Event': bubbles, cancelBubble, cancelable, composed, and 18 more.",
		"test-workspace/tsc/withDotValue/main.vue(2,25): error TS2345: Argument of type 'number' is not assignable to parameter of type 'Event'.",
		"test-workspace/tsc/withDotValue/main.vue(3,17): error TS2345: Argument of type 'number' is not assignable to parameter of type 'Event'.",
		"test-workspace/tsc/withDotValue/main.vue(4,28): error TS2345: Argument of type 'number' is not assignable to parameter of type 'Event'.",
		"test-workspace/tsc/withDotValue/main.vue(5,28): error TS2345: Argument of type 'number' is not assignable to parameter of type 'Event'.",
		"test-workspace/tsc/withDotValue/main.vue(6,20): error TS2345: Argument of type 'number' is not assignable to parameter of type 'Event'.",
		"test-workspace/tsc/withDotValue/main.vue(7,24): error TS2740: Type 'TemplateStringsArray' is missing the following properties from type 'Event': bubbles, cancelBubble, cancelable, composed, and 18 more.",
		"test-workspace/tsc/withDotValue/main.vue(8,16): error TS2740: Type 'TemplateStringsArray' is missing the following properties from type 'Event': bubbles, cancelBubble, cancelable, composed, and 18 more.",
		"test-workspace/tsc/withDotValue/main.vue(9,27): error TS2740: Type 'TemplateStringsArray' is missing the following properties from type 'Event': bubbles, cancelBubble, cancelable, composed, and 18 more.",
	]);
});
