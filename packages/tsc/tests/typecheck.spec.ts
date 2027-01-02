import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { runTsc } from './utils.ts';

/**
 * The `tsc` to run: `typescript`, the TypeScript of this repository, or an alias of the `typescript` of npm in the root
 * `package.json`, as `typescript-5`, for vue-tsc to run in the `tsc` that most users have. CI runs each alias in a job
 * of its own.
 */
const typescript = process.env.VUE_TSC_TEST_TYPESCRIPT ?? 'typescript';

test(`vue-tsc on ${typescript}`, () => {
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

	const { output, exitCode } = runTsc('tsc', typescript);
	assert.equal(exitCode, 2);
	if (typescript === 'typescript') {
		assert.deepStrictEqual(output.sort(), expected);
	}
	else {
		// the wording of a message is TypeScript's own: the errors are compared by position and code, and by the
		// message of vue-tsc for a code generation that failed
		const { instead, also } = typescript === 'typescript-5.0' ? differencesOf50 : differencesOfStockTypeScript;
		assert.deepStrictEqual(
			output.map(errorOf).sort(),
			[
				...expected.map(errorOf).flatMap(error => error in instead ? instead[error]! : error),
				...also,
			].sort(),
		);
	}
});

function errorOf(line: string) {
	const error = line.match(/^.*?: error TS\d+/)?.[0] ?? line;
	const vueMessage = line.match(/\[Vue\][^"]*/)?.[0];
	return vueMessage ? `${error} ${vueMessage}` : error;
}

/** The errors that a version reports `instead` of the expected ones, and those that it `also` reports. */
interface Differences {
	instead: Record<string, string | []>;
	also: string[];
}

/** The `tsc` of TypeScript 5.9 and 6.0. */
const differencesOfStockTypeScript: Differences = {
	instead: {
		// an argument that is not assignable: TypeScript 7 reports what the type lacks (TS2740), 5.9 and 6.0 report that the
		// argument is not assignable (TS2345), with what it lacks beneath
		'test-workspace/tsc/withDotValue/main.vue(7,24): error TS2740':
			'test-workspace/tsc/withDotValue/main.vue(7,24): error TS2345',
		'test-workspace/tsc/withDotValue/main.vue(8,16): error TS2740':
			'test-workspace/tsc/withDotValue/main.vue(8,16): error TS2345',
		'test-workspace/tsc/withDotValue/main.vue(9,27): error TS2740':
			'test-workspace/tsc/withDotValue/main.vue(9,27): error TS2345',
		'test-workspace/tsc/withDotValue/main.vue(10,19): error TS2740':
			'test-workspace/tsc/withDotValue/main.vue(10,19): error TS2345',
		// the only variable of a pattern: TypeScript 7 reports the variable, 5.9 and 6.0 the pattern
		'test-workspace/tsc/_failed_unusedSlotProp/main.vue(9,19): error TS6133':
			'test-workspace/tsc/_failed_unusedSlotProp/main.vue(9,17): error TS6133',
	},
	also: [],
};

/** The `tsc` of TypeScript 5.0. */
const differencesOf50: Differences = {
	instead: {
		...differencesOfStockTypeScript.instead,
		// it writes the private name out in the declaration
		'test-workspace/tsc/_failed_#4569/main.vue(1,33): error TS4025': [],
		// an unknown property has no code of its own before 5.3, and is reported on `name: value` instead of the name
		'test-workspace/tsc/_failed_directive_arity/main.vue(11,16): error TS2353':
			'test-workspace/tsc/_failed_directive_arity/main.vue(11,16): error TS2322',
		'test-workspace/tsc/_failed_fragment_props/main.vue(9,32): error TS2353':
			'test-workspace/tsc/_failed_fragment_props/main.vue(9,31): error TS2345',
		'test-workspace/tsc/_failed_unknownComponent/mixed.vue(17,19): error TS2353':
			'test-workspace/tsc/_failed_unknownComponent/mixed.vue(17,18): error TS2345',
		// a call without a matching overload is reported on the call instead of the argument
		'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(6,2): error TS2769':
			'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(5,1): error TS2769',
		'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(9,2): error TS2769':
			'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(8,1): error TS2769',
		'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(14,2): error TS2769':
			'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(13,1): error TS2769',
	},
	also: [
		// the same: `@ts-expect-error` stands above the argument
		'test-workspace/tsc/#6236/main.vue(47,1): error TS2769',
		'test-workspace/tsc/#6236/main.vue(48,2): error TS2578',
		// the keys of a `v-for` over a type parameter without a constraint: 5.4 resolves them
		'test-workspace/tsc/#3656/child.vue(30,55): error TS2339',
		'test-workspace/tsc/#3656/child.vue(31,30): error TS2339',
		// a variable stays narrowed in a function after its last assignment: since 5.4
		'test-workspace/tsc/#4391/main.vue(11,9): error TS2322',
		// JSDoc `@import`: since 5.5
		'test-workspace/tsc/#4899/main.vue(11,13): error TS2304',
		// the value of a type parameter that is a union of refs narrows it: since 5.3
		'test-workspace/tsc/#6237/generic-ref-discriminant.vue(7,43): error TS2540',
		'test-workspace/tsc/#6237/generic-setter-discriminant.vue(9,2): error TS2578',
		'test-workspace/tsc/#6237/generic-setter-discriminant.vue(11,2): error TS2578',
		// a parameter with a type of JSDoc in the argument of a generic call, as an `emits` of JavaScript: `any` until 5.9
		'test-workspace/tsc/script-options-beside-setup/circular/main.vue(84,43): error TS2345',
		'test-workspace/tsc/script-options-beside-setup/main.vue(72,47): error TS2345',
		// the type of the component in its own events, also without a `<script setup>`
		'test-workspace/tsc/script-options-beside-setup/circular/emits.vue(1,19): error TS7022',
		'test-workspace/tsc/script-options-beside-setup/circular/emits.vue(4,1): error TS7022',
		'test-workspace/tsc/script-options-beside-setup/circular/emits.vue(11,25): error TS7022',
		'test-workspace/tsc/script-options-beside-setup/circular/emits.vue(15,14): error TS2339',
		'test-workspace/tsc/script-options-beside-setup/circular/main.vue(115,30): error TS7006',
		'test-workspace/tsc/script-options-beside-setup/circular/main.vue(115,46): error TS2345',
		'test-workspace/tsc/script-options-beside-setup/circular/main.vue(116,2): error TS2578',
	],
};

const expected = [
	'test-workspace/tsc/_failed_#3632/both.vue(3,1): error TS1109: Expression expected.',
	'test-workspace/tsc/_failed_#3632/both.vue(7,1): error TS1109: Expression expected.',
	'test-workspace/tsc/_failed_#3632/script.vue(3,1): error TS1109: Expression expected.',
	'test-workspace/tsc/_failed_#3632/scriptSetup.vue(3,1): error TS1109: Expression expected.',
	"test-workspace/tsc/_failed_#4569/main.vue(1,33): error TS4025: Exported variable '__VLS_export' has or is using private name 'Props'.",
	"test-workspace/tsc/_failed_#5071/withScript.vue(5,26): error TS1005: ';' expected.",
	"test-workspace/tsc/_failed_#5071/withoutScript.vue(2,26): error TS1005: ';' expected.",
	'test-workspace/tsc/_failed_#5823/main.vue(6,13): error TS1109: Expression expected.',
	`test-workspace/tsc/_failed_#6456/main.vue(1,1): error TS1360: Type '0' does not satisfy the expected type '"[Vue] Failed to generate the virtual code: The template does not write the tag 'component' of the element at 1.7976931348623157e+308."'.`,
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
	"test-workspace/tsc/_failed_directive_generic/main.vue(20,18): error TS2322: Type '(_a: string) => void' is not assignable to type '(a: 1) => void'.\n  Types of parameters '_a' and 'a' are incompatible.\n    Type 'number' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_directive_generic/main.vue(21,15): error TS2322: Type 'string' is not assignable to type 'number'.",
	"test-workspace/tsc/_failed_directive_generic/main.vue(21,20): error TS2322: Type '(_a: string) => void' is not assignable to type '(a: number) => void'.\n  Types of parameters '_a' and 'a' are incompatible.\n    Type 'number' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_directive_generic/main.vue(22,22): error TS2322: Type '(_a: string) => void' is not assignable to type '(a: 1) => void'.\n  Types of parameters '_a' and 'a' are incompatible.\n    Type 'number' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_directive_generic/main.vue(23,15): error TS2769: No overload matches this call.\n  The last overload gave the following error.\n    Type 'boolean' is not assignable to type 'number'.",
	"test-workspace/tsc/_failed_directive_generic/main.vue(24,21): error TS2322: Type 'string' is not assignable to type 'number'.",
	"test-workspace/tsc/_failed_directives/main.vue(14,6): error TS2339: Property 'notExist' does not exist on type 'ComponentPublicInstance<{}, {}, {}, {}, {}, {}, {}, {}, false, ComponentOptionsBase<any, any, any, any, any, any, any, any, any, {}, {}, string, {}, {}, {}, string, ComponentProvideOptions>, ... 4 more ..., any>'.",
	"test-workspace/tsc/_failed_directives/main.vue(17,2): error TS2578: Unused '@ts-expect-error' directive.",
	"test-workspace/tsc/_failed_directives/main.vue(20,2): error TS2578: Unused '@ts-expect-error' directive.",
	"test-workspace/tsc/_failed_directives/main.vue(9,6): error TS2339: Property 'notExist' does not exist on type 'ComponentPublicInstance<{}, {}, {}, {}, {}, {}, {}, {}, false, ComponentOptionsBase<any, any, any, any, any, any, any, any, any, {}, {}, string, {}, {}, {}, string, ComponentProvideOptions>, ... 4 more ..., any>'.",
	"test-workspace/tsc/_failed_exportDefault_semicolon/operator.vue(2,46): error TS1005: ';' expected.",
	"test-workspace/tsc/_failed_exportDefault_semicolon/options.vue(2,36): error TS1005: ';' expected.",
	"test-workspace/tsc/_failed_exportDefault_semicolon/withScriptSetup.vue(2,40): error TS1005: ';' expected.",
	"test-workspace/tsc/_failed_fragment_props/main.vue(12,46): error TS2339: Property 'bar' does not exist on type '{ id: number; }'.",
	"test-workspace/tsc/_failed_fragment_props/main.vue(12,54): error TS2339: Property 'baz' does not exist on type '{ id: number; }'.",
	"test-workspace/tsc/_failed_fragment_props/main.vue(6,31): error TS2322: Type '{ id: number; }' is not assignable to type 'PropertyKey | undefined'.",
	"test-workspace/tsc/_failed_fragment_props/main.vue(9,32): error TS2353: Object literal may only specify known properties, and 'foo' does not exist in type 'HTMLAttributes & ReservedProps'.",
	"test-workspace/tsc/_failed_generic_syntax/unbalanced.vue(1,56): error TS1005: '>' expected.",
	'test-workspace/tsc/_failed_generic_syntax/unfinished.vue(1,46): error TS1110: Type expected.',
	'test-workspace/tsc/_failed_generic_syntax/unterminated.vue(1,46): error TS1002: Unterminated string literal.',
	'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(14,2): error TS2769: No overload matches this call.\n'
	+ '  The last overload gave the following error.\n'
	+ "    Object literal may only specify known properties, and ''default'' does not exist in type 'DefineModelRuntimeOptions<number, number, number>'.",
	'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(6,2): error TS2769: No overload matches this call.\n'
	+ '  The last overload gave the following error.\n'
	+ "    Object literal may only specify known properties, and 'default' does not exist in type 'DefineModelRuntimeOptions<number, number, number>'.",
	'test-workspace/tsc/_failed_modelDefaultMethod/main.vue(9,2): error TS2769: No overload matches this call.\n'
	+ '  The last overload gave the following error.\n'
	+ "    Object literal may only specify known properties, and 'default' does not exist in type 'DefineModelRuntimeOptions<number, number, number>'.",
	"test-workspace/tsc/_failed_noPropertyAccessFromIndexSignature/unknownSlot.vue(6,14): error TS2339: Property 'footer' does not exist on type 'Readonly<__VLS_Slots> & __VLS_Slots'.",
	"test-workspace/tsc/_failed_noPropertyAccessFromIndexSignature_nonStrict/unknownSlot.vue(6,14): error TS2339: Property 'footer' does not exist on type 'Readonly<__VLS_Slots> & __VLS_Slots'.",
	"test-workspace/tsc/_failed_options_satisfies/call-instance.vue(4,16): error TS1360: Type 'DefineComponent<ExtractPropTypes<{ foo: { type: StringConstructor; required: true; }; }>, {}, {}, {}, {}, ComponentOptionsMixin, ... 13 more ..., any>' does not satisfy the expected type '{ foo: string; }'.",
	"test-workspace/tsc/_failed_templateNarrowing/callback.vue(10,34): error TS2322: Type 'Promise<number>' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_templateNarrowing/callback.vue(9,22): error TS2322: Type 'number' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_templateNarrowing/main.vue(7,5): error TS18048: 'maybe.value' is possibly 'undefined'.",
	"test-workspace/tsc/_failed_unknownComponent/mixed.vue(16,10): error TS2322: Type 'number' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_unknownComponent/mixed.vue(17,19): error TS2353: Object literal may only specify known properties, and 'bar' does not exist in type '{ readonly foo: string; } & VNodeProps & AllowedComponentProps & ComponentCustomProps'.",
	"test-workspace/tsc/_failed_unknownComponent/permissive.vue(13,10): error TS2322: Type 'number' is not assignable to type 'string'.",
	"test-workspace/tsc/_failed_unknownComponent/permissive.vue(14,40): error TS2339: Property 'notExist' does not exist on type 'number'.",
	"test-workspace/tsc/_failed_unknownComponent/strict.vue(8,3): error TS2339: Property 'UnknownWidget' does not exist on type '{}'.",
	"test-workspace/tsc/_failed_unknownComponent/strict.vue(9,3): error TS2339: Property 'unknown-widget' does not exist on type '{}'.",
	"test-workspace/tsc/_failed_unusedSlotProp/main.vue(11,12): error TS6133: 'item' is declared but its value is never read.",
	"test-workspace/tsc/_failed_unusedSlotProp/main.vue(9,19): error TS6133: 'item' is declared but its value is never read.",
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
];
