import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as ts from 'typescript';
import {
	createSourceScript,
	createVueLanguagePlugin,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
	getMapper,
	shouldReportDiagnostics,
	type VueCodeInformation,
} from '../index.js';

function getSyntaxErrors(fileName: string, code: string) {
	const ast = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest);
	return (ast as ts.SourceFile & { parseDiagnostics: ts.DiagnosticWithLocation[] }).parseDiagnostics;
}

const plugin = createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions());

/** The syntax errors of the generated code that have a place in `source`, as an editor and `vue-tsc` report them. */
function getReportedErrors(source: string) {
	const sourceScript = createSourceScript([plugin], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(source),
	})!;
	const script = [...forEachEmbeddedCode(sourceScript.generated!.root)].find(code => code.id === 'script_ts')!;
	const map = getMapper(sourceScript, script);
	return getSyntaxErrors('/Comp.ts', script.text).flatMap(({ code, start, length }) => {
		const isReported = (data: VueCodeInformation) => shouldReportDiagnostics(data, undefined, code);
		for (const [sourceStart, sourceEnd] of map.toSourceRange(start, start + length, true, isReported)) {
			return [{ code, start: sourceStart, end: sourceEnd }];
		}
		return [];
	});
}

// what TypeScript reports for the same code in a file of its own is the expected result
describe('a syntax error in <script> is reported once, where it is', () => {
	const setup: Record<string, string[]> = {
		'defaults of a destructure': [
			`const { a = 1 + } = defineProps<{ a?: number }>();`,
			`const { a = { b: 1 c: 2 } } = defineProps<{ a?: object }>();`,
			`const { a: = 1 } = defineProps<{ a?: number }>();`,
			`const { a = 1 } = defineProps<{ a?: number | }>();`,
			`const { a = 1 + } = defineProps(['a']);`,
		],
		defineProps: [
			`defineProps<Foo & >();`,
			`const props = defineProps<Foo & >();`,
			`const props = defineProps<{ a: string | }>();`,
			`const { a } = defineProps<Foo & >();`,
			`toRefs(defineProps<Foo & >());`,
			`withDefaults(defineProps<Foo & >(), { a: 1 });`,
			`const props = withDefaults(defineProps<{ a?: number }>(), { a: 1 + });`,
			`defineProps<Foo &\n\t// comment\n>();`,
		],
		'the names of defineProps': [
			`defineProps(['a' 'b']);`,
			`defineProps(['a', );`,
			`defineProps(['a', 'b';`,
			`defineProps(['a'] 1);`,
			`const props = defineProps(['a' 'b']);`,
			`const { a } = defineProps(['a' 'b']);`,
			`defineProps(['a' 'b']); defineModel();`,
		],
		// these are generated in front of the others
		'an import that is not at the start': [
			`const a = 1 +\nimport b from 'b';`,
			`const a = [1,\nimport b from 'b';`,
			`foo(1\nimport b from 'b';`,
			`const a = 1 import b from 'b';`,
			`const a = 1;\nimport b from 'b' foo();`,
			`import b from 'b' foo();`,
		],
		defineEmits: [`defineEmits<() => >();`, `const emit = defineEmits<() => >();`],
		defineSlots: [`defineSlots<Foo & >();`, `const slots = defineSlots<Foo & >();`],
		defineExpose: [`defineExpose<Foo & >();`, `defineExpose(1 + );`, `defineExpose({ a: 1 + });`],
		'defineModel beside defineProps': [`defineProps<{ a: string }>(); defineModel({ default: 1 + });`],
		'useTemplateRef and useCssModule': [
			`const ref = useTemplateRef(1 + );`,
			`const ref = useTemplateRef({ a: });`,
			`const style = useCssModule(1 + );`,
			`const style = useCssModule<{ a: string | }>('a');`,
		],
	};
	const generic: Record<string, string[]> = {
		'the names of defineProps in a generic component': setup['the names of defineProps']!,
		'`declare` in a generic component': [
			`declare const a: string | ;`,
			`declare let a: ;`,
			`declare const a: Array<string;`,
			`declare function a(b: ): void;`,
			`declare function a(): void declare const b: 1;`,
			`declare function a(): void foo();`,
			`declare enum A ;`,
			`declare enum A\nfoo();`,
			`const a = 1 +\ndeclare enum A {}`,
			`const a = 1 declare enum A {}`,
		],
	};
	const script: Record<string, string[]> = {
		'the options of <script>': [
			`export default { props: { a: 1 + } };`,
			`export default { data() { return { a: [1, , 2] b: 1 } } };`,
			`export default 1 + ;`,
		],
	};
	for (
		const [tag, groups] of [
			[`<script setup lang="ts">`, setup],
			[`<script setup lang="ts" generic="T">`, generic],
			[`<script lang="ts">`, script],
		] as const
	) {
		for (const [name, codes] of Object.entries(groups)) {
			test(name, () => {
				for (const code of codes) {
					const expected = getSyntaxErrors('/plain.ts', `\n${code}\n`);
					assert.ok(expected.length, `${code} has a syntax error`);
					assert.deepStrictEqual(
						getReportedErrors(`${tag}\n${code}\n</script>\n`).map(({ code, start }) => ({ code, start })),
						expected.map(({ code, start }) => ({ code, start: tag.length + start })),
						code,
					);
				}
			});
		}
	}
});

// The generated code can be well formed where a script is not, so that TypeScript has nothing to report. Each of these scripts
// is also tried with random damage: at least one of its errors has to be reported, at its place.
describe('a script with a syntax error has one', () => {
	const options = `export default { props: { z: String }, emits: ['y'], data() { return { v: 1 } } };`;
	// the code of the tag has a `*/`, and that of its prop a backtick: they would close a comment and a string of the script
	const template = `\n</script>\n<template><Foo :a="\`\`">{{ x }}</Foo></template>`;
	const setup = [
		`import a from 'a';`,
		`const x = foo(1, 2);`,
		`let y: string | number;`,
		`if (x) { y = 1 }`,
		`function f(a: number) { return a + 1 }`,
		`declare const q: string;`,
		`declare enum E { A, B }`,
		`declare class K { a: string }`,
		`interface I { a: string; b(): void }`,
		`const p = defineProps(['a', 'b']);`,
		`defineProps({ a: String, b: { type: Number, default: 1 } });`,
		`const { c = 1, d } = defineProps<{ c?: number, d: 2 }>();`,
		`const w = withDefaults(defineProps<{ c?: number }>(), { c: 1 });`,
		`const em = defineEmits<{ x: [a: 1] }>();`,
		`const m = defineModel<string>('m', { default: 'x' });`,
		`defineExpose({ x, y });`,
		`const t = \`a\${x}b\`;`,
		`defineSlots<{ a(p: { b: 1 }): any }>();`,
		`const r = useTemplateRef('r');`,
		`// a comment`,
	];
	const script = [
		options,
		`export default defineComponent({ props: { z: String }, expose: ['a'], components: { B } });`,
		`export default { ...o, emits: { a: (x: number) => true } } satisfies O;`,
		`export const k = 1;`,
	];
	const kinds: Record<string, [before: string, statements: string[], after: string]> = {
		'<script setup>': [`<script setup lang="ts">`, setup, template],
		'a generic component': [`<script setup lang="ts" generic="T">`, setup, template],
		'<script setup> beside <script>': [
			`<script lang="ts">\n${options}\n</script>\n<script setup lang="ts">`,
			setup,
			template,
		],
		'<script>': [`<script lang="ts">`, script, template],
		'<script> beside <script setup>': [
			`<script lang="ts">`,
			script,
			`\n</script>\n<script setup lang="ts">\n${setup[1]}${template}`,
		],
	};

	function assertReported([before, , after]: typeof kinds[string], code: string) {
		// a module, as the script is a part of one
		const prefix = `export {};`;
		const block = `\n${code}\n`;
		const expected = getSyntaxErrors('/plain.ts', prefix + block).map(({ start, length }) => {
			const end = start + length - prefix.length;
			return [start - prefix.length, end + /^\s*/.exec(block.slice(end))![0].length] as const;
		});
		const reported = getReportedErrors(before + block + after.slice(1))
			.map(({ start, end }) => [start - before.length, end - before.length] as const)
			.filter(([start]) => start >= 0 && start <= block.length);
		if (expected.length) {
			assert.ok(
				reported.some(([start, end]) => expected.some(error => start <= error[1] && end >= error[0])),
				`${before}${block}: ${JSON.stringify({ expected, reported })}`,
			);
		}
		else {
			assert.deepStrictEqual(reported, [], before + block);
		}
		return expected.length;
	}

	const named: Record<string, string[]> = {
		'a `}` too many at the end': [`function f() { return 1 }\n}`, `const a = 1;\n}\n}`],
		'the options of defineModel beside another macro': [
			`const p = defineProps<{ a: 1 }>();\nconst m = defineModel<string>('m', { default 'x' });`,
		],
		'what the end of the script leaves open': [`class A {`, `if (a) { b()`, `const a = \`b`, `/* a`],
	};
	for (const [name, codes] of Object.entries(named)) {
		test(name, () => {
			for (const kind of Object.values(kinds)) {
				for (const code of codes) {
					assert.ok(assertReported(kind, code), `${code} has a syntax error`);
				}
			}
		});
	}

	test('none for what is an error outside of a module only', () => {
		for (const kind of Object.values(kinds)) {
			assert.strictEqual(assertReported(kind, `const a = await [];`), 0);
		}
	});

	const tokens = ['(', '{', '[', '<', ',', '+', '}', ')', ']', '>', '|', ';', '`', `'`, '/*', ':', '?', 'const', '='];
	for (const [name, kind] of Object.entries(kinds)) {
		test(`random damage: ${name}`, () => {
			let seed = 1;
			const random = (n: number) => (seed = seed * 48271 % 2147483647) % n;
			const pick = <T>(list: readonly T[]) => list[random(list.length)]!;
			let damaged = 0;
			for (let i = 0; i < 100; i++) {
				const code = Array.from({ length: 1 + random(3) }, () => pick(kind[1])).join(random(4) ? '\n' : ' ');
				const ranges = [...code.matchAll(/\w+|[^\w\s]/g)].map(({ 0: text, index }) =>
					[index, index + text.length] as const
				);
				const [start, end] = pick(ranges);
				const [before, token, after] = [code.slice(0, start), code.slice(start, end), code.slice(end)];
				damaged += +!!assertReported(
					kind,
					pick([
						`${before}${after}`,
						`${before}${token} ${token}${after}`,
						`${before}${pick(tokens)}${token}${after}`,
						`${code}\n${pick(tokens)}`,
					]),
				);
			}
			assert.ok(damaged > 50, `${damaged} of them have a syntax error`);
		});
	}
});
