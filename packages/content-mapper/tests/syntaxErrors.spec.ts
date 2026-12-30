import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot, runTsc } from './utils.ts';

const types = [`string | `, `Foo & `, `{ a: string; b?: | }`, `Array<string | >`, `() => `, `Foo & // comment\n`];
const values = [`1 + `, `foo.`, `{ a: }`, `{ a: 1 b: foo. }`, `() => { 1 + }`, `f(1, , 2)`, `1 as `];

/** Each piece of script that has `T` or `V` in it, with each unfinished type or value in its place. */
const setup = [
	`defineProps<T>();`,
	`const props = defineProps<T>();`,
	`const { a = 1 } = defineProps<T>();`,
	`toRefs(defineProps<T>());`,
	`withDefaults(defineProps<T>(), { a: 1 });`,
	`defineProps(V);`,
	`const props = defineProps({ a: V });`,
	`const { a } = defineProps({ a: { type: String, default: V } });`,
	`const props = withDefaults(defineProps<{ a?: number }>(), { a: V });`,
	`const { a: b = V, c = 1 } = defineProps<{ a?: number; c?: number }>();`,
	`defineModel<T>();`,
	`const [model, modifiers] = defineModel<string, T>('a', { required: true });`,
	`const model = defineModel<string, string, string, T>();`,
	`const model = defineModel({ type: V });`,
	`defineModel({ default: V });`,
	`defineProps<{ a: string }>(); defineModel({ default: V });`,
	`defineEmits<T>();`,
	`const emit = defineEmits([V]);`,
	`defineSlots<T>();`,
	`defineExpose<T>();`,
	`defineExpose({ a: V });`,
	`defineExpose(V);`,
	`const ref = useTemplateRef(V);`,
	`const style = useCssModule(V);`,
	`const a = 1; import { ref } from\nconst b = 2;`,
	`defineExpose({ a: 1 );\nconst b = 1;`,
	`defineExpose('abc);\nconst b = 1;`,
	`defineProps<{ a: string }>(;`,
	// not closed, up to the end of the script
	`defineProps('abc);`,
];
/** Code of a generic component, whose setup code is in a function. */
const ambient = [
	`declare const a: T;`,
	`declare let a: T, b: T;`,
	`declare function a(b: T): void;`,
	`declare function a(): T;`,
	`declare type A = T;`,
	`declare class A { a: T }`,
];
const options = [
	`export default V;`,
	`export default { props: { a: V } };`,
	`export default { components: { a: V } };`,
	`export default { expose: ['a'], data() { return { a: V }; } };`,
	`export default { name: 'A' } as T;`,
	`export default { name: 'A' } satisfies T;`,
	// no `;` before the next statement
	`export default { name: 'A' } const b = 1;`,
	`export default { expose: ['a'] }const b = 1;`,
	`export default { name: 'A' } as any const b = 1;`,
	`export default { name: 'A' } as\nconst b = 1;`,
	`export default Object.assign({ name: 'A' }) const b = 1;`,
];

// The parser of TypeScript tells the expected errors: those of the same code in a file of its own. No list of errors, as
// it would only say what TypeScript says.
test('a syntax error in a script block is reported once, where it is', () => {
	const directory = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.syntax-errors-'));
	try {
		fs.writeFileSync(
			path.join(directory, 'tsconfig.json'),
			JSON.stringify({ extends: '../tsconfig.base.json', include: ['*'] }),
		);
		const codes = new Map<string, string>();
		for (
			const [tag, templates] of [
				['script setup', setup],
				['script setup generic="G"', ambient],
				['script', options],
			] as const
		) {
			for (const template of templates) {
				const fragments = /\bT\b/.test(template) ? types : /\bV\b/.test(template) ? values : [''];
				for (const fragment of fragments) {
					const code = template.replace(/\b[TV]\b/, () => fragment);
					const name = `Case${codes.size}`;
					codes.set(name, code);
					fs.writeFileSync(
						path.join(directory, `${name}.vue`),
						`<${tag} lang="ts">\n${code}\n</script>\n<template>{{ $props }}{{ $slots }}</template>\n`,
					);
					fs.writeFileSync(path.join(directory, `${name}Plain.ts`), `\n${code}\n`);
				}
			}
		}

		const { stdout } = runTsc(['-p', directory, '--runExternalCode', '--pretty', 'false']);
		const reported = new Map<string, string[]>();
		// an error without a place in the component has a second line that says so
		for (
			const [, name, place, rest] of stdout.matchAll(
				/^.*?(Case\d+(?:Plain)?)\.\w+\((\d+,\d+)\): error (.*(?:\r?\n +.*)*)/gm,
			)
		) {
			reported.set(name!, [...reported.get(name!) ?? [], `${place} ${rest}`]);
		}
		const actual: Record<string, string[] | undefined> = {};
		const expected: Record<string, string[] | undefined> = {};
		for (const [name, code] of codes) {
			actual[code] = reported.get(name);
			expected[code] = reported.get(`${name}Plain`);
			assert.ok(expected[code], `${code} has a syntax error`);
		}
		assert.deepStrictEqual(actual, expected);
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});
