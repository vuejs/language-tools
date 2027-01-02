import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { loadTypeScript } from '../lib/typescript/loadTypeScript.js';
import { generate, repositoryRoot, runTsc } from './utils.ts';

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
/** A `}` too many on the line of a statement, which is one error. */
const closed = [`const a = { b: 1 } }`, `foo() }`];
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
	const cases: ScriptCase[] = [];
	for (
		const [tag, templates] of [
			['script setup', [...setup, ...closed, `await }`]],
			['script setup generic="G"', [...ambient, ...closed]],
			['script', options],
		] as const
	) {
		for (const template of templates) {
			const fragments = /\bT\b/.test(template) ? types : /\bV\b/.test(template) ? values : [''];
			for (const fragment of fragments) {
				const code = template.replace(/\b[TV]\b/, () => fragment);
				cases.push({
					before: `<${tag} lang="ts">`,
					code,
					after: `\n</script>\n<template>{{ $props }}{{ $slots }}</template>\n`,
				});
			}
		}
	}
	const actual: Record<string, string[]> = {};
	const expected: Record<string, string[]> = {};
	for (const { before, code, component, plain } of getErrors(cases)) {
		const name = `${before}\n${code}`;
		actual[name] = component.map(({ text }) => text);
		expected[name] = plain.map(({ text }) => text);
		assert.ok(plain.length, `${name} has a syntax error`);
	}
	assert.deepStrictEqual(actual, expected);
});

// The generated code can be well formed where a script is not, so that TypeScript has nothing to report: a `}` too many
// closes a function around the script, and what the script lacks can be in the code after it. Each kind of script is also
// tried with random damage: it has to have one of its errors, at its place.
test('a script with a syntax error has one at its place', () => {
	const options = `export default { props: { z: String }, emits: ['y'], data() { return { v: 1 } } };`;
	// the code of the tag has a `*/`, and that of its prop a backtick: they would close a comment and a string of the script
	const template = `\n</script>\n<template><Foo :a="\`\`">{{ x }}</Foo></template>\n`;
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
	const kinds: [before: string, statements: string[], after: string][] = [
		[`<script setup lang="ts">`, setup, template],
		[`<script setup lang="ts" generic="T">`, setup, template],
		[`<script lang="ts">\n${options}\n</script>\n<script setup lang="ts">`, setup, template],
		[`<script lang="ts">`, script, template],
		[`<script lang="ts">`, script, `\n</script>\n<script setup lang="ts">\n${setup[1]}${template}`],
	];
	const named = [
		// a `}` too many
		`function f() { return 1 }\n}`,
		`const a = 1;\n}\n}`,
		`const a = { b: 1 } }`,
		`}\nconst a = 1;`,
		// what the end leaves open
		`class A {`,
		`if (a) { b()`,
		`if (a) { if (b) {}`,
		`switch (a) { case 1: b()`,
		`const a = \`b`,
		`const a = \`b\${c}d`,
		`/* a`,
		`if (a) { b() /* c`,
		// what generated code around or behind it could give
		`const p = defineProps<{ a: 1 }>();\nconst m = defineModel<string>('m', { default 'x' });`,
		`const r = useTemplateRef('r'();`,
		`const r = useTemplateRef('r';`,
		`const s = useCssModule('s'();`,
		`const s = useAttrs(;`,
		`const const p = defineProps<{ a: 1 }>();`,
		`import b from 'b' foo();`,
		`const a = 1;\nimport b from 'b' foo();`,
		// what is generated in another place, as the code in front of it is unfinished
		`const a = 1 +\nimport b from 'b';`,
		`const a = [1,\nimport b from 'b';`,
		`foo(1\nimport b from 'b';`,
		`const a = 1 import b from 'b';`,
		`const a = 1 +\ndeclare enum A {}`,
		`const a = 1 declare enum A {}`,
		`declare enum A ;`,
		`declare enum A\nfoo();`,
		`declare function a(): void declare const b: 1;`,
		`declare function a(): void foo();`,
		`declare const a: string | ;`,
		`declare let a: ;`,
		`declare const a: Array<string;`,
		`declare function a(b: ): void;`,
		`defineProps(['a' 'b']);`,
		`defineProps(['a', );`,
		`defineProps(['a', 'b';`,
		`defineProps(['a'] 1);`,
		`const { a } = defineProps(['a' 'b']);`,
		`defineProps(['a' 'b']); defineModel();`,
	];
	const namedScript = [
		`export const k = 1 export default { props: {} };`,
		`export default defineComponent({ props: {}, expose: ['a'] };`,
	];
	const tokens = ['(', '{', '[', '<', ',', '+', '}', ')', ']', '>', '|', ';', '`', `'`, '/*', ':', '?', 'const', '='];
	const cases: ScriptCase[] = [];
	for (const [before, statements, after] of kinds) {
		for (const code of [...named, ...statements === script ? namedScript : []]) {
			cases.push({ before, code, after });
		}
		let seed = 1;
		const random = (n: number) => (seed = seed * 48271 % 2147483647) % n;
		const pick = <T>(list: readonly T[]) => list[random(list.length)]!;
		for (let i = 0; i < 50; i++) {
			const code = Array.from({ length: 1 + random(3) }, () => pick(statements)).join(random(4) ? '\n' : ' ');
			const { 0: token, index } = pick([...code.matchAll(/\w+|[^\w\s]/g)]);
			const [start, end] = [code.slice(0, index), code.slice(index + token.length)];
			cases.push({
				before,
				code: pick([
					`${start}${end}`,
					`${start}${token} ${token}${end}`,
					`${start}${pick(tokens)}${token}${end}`,
					`${code}\n${pick(tokens)}`,
				]),
				after,
			});
		}
	}
	let damaged = 0;
	for (const { before, code, component, plain } of getErrors(cases)) {
		if (plain.length) {
			damaged++;
			// what is missing at the end of the code is reported in front of the line break after it, or behind it
			assert.ok(
				component.some(({ line }) => plain.some(error => Math.abs(line - error.line) <= 1)),
				`${before}\n${code}\n${JSON.stringify({ plain, component })}`,
			);
		}
	}
	assert.ok(damaged > cases.length / 2, `${damaged} of ${cases.length} have a syntax error`);
});

// What an editor has while a script is being written: each prefix of it, char by char.
test('each prefix of a script has the errors of TypeScript at their places, and the template knows its variables', () => {
	const scripts = [
		`function f(a = 1) { if (a) { } else { } }`,
		`switch (count) { case 1: f() }`,
		`try { f() } catch (e) { }`,
		`do { f() } while (count)`,
		`namespace N { const a = 1 }`,
		`declare global { interface A { a: 1 } }`,
		`class A { b = [1]; c() { f() } }`,
		`f(() => { f({ a() { f() } }) })`,
		'const a = `b${f(`c`)}` /* d */ } f()',
		`a?.b.c; let d: E.F`,
	];
	const before = `const count = 1;`;
	const options = `export default { data() { return { v: 1 } } };`;
	const kinds = {
		setup: `<script setup lang="ts">\n${before}`,
		generic: `<script setup lang="ts" generic="T">\n${before}`,
		beside: `<script lang="ts">\n${options}\n</script>\n<script setup lang="ts">\n${before}`,
		script: `<script lang="ts">\n${before}`,
		js: `<script setup>\n${before}`,
	};
	const cases: (ScriptCase & { kind: string })[] = [];
	for (const [kind, before] of Object.entries(kinds)) {
		for (const script of scripts) {
			for (let end = 1; end <= script.length; end++) {
				const after = `${end % 2 ? '' : '\n'}</script>\n<template>{{ count }}</template>\n`;
				cases.push({ kind, before, code: script.slice(0, end), after, isJs: kind === 'js' });
			}
		}
	}
	const faults: Record<string, Record<string, Set<string>>> = {};
	for (const { kind, before, code, after, component, plain } of getErrors(cases)) {
		const message = `${before}\n${code}${after}${JSON.stringify({ plain, component })}`;
		const placed = component.filter(({ line, text }) => line > 0 && !text.includes('virtual code'));
		assert(
			plain.length
				? plain.some(expected => placed.some(actual => Math.abs(actual.line - expected.line) <= 1))
				: !component.length,
			message,
		);
		assert(knowsCount(`${before}\n${code}${after}`), message);
		const addFault = (fault: string) => ((faults[code.trimEnd()] ??= {})[fault] ??= new Set()).add(kind);
		if (placed.length < component.length) {
			addFault('no place');
		}
		for (const [index, { text }] of component.entries()) {
			if (component.findIndex(error => error.text === text) < index) {
				addFault(`${/TS\d+/.exec(text)![0]} twice`);
			}
		}
	}
	// What is open takes the generated code for parameters, members or a condition of its own, which has errors there too.
	assert.deepStrictEqual(
		Object.fromEntries(
			Object.entries(faults).map(([code, faults]) => [
				code,
				Object.entries(faults).map(([fault, kinds]) => `${fault}: ${[...kinds].join(' ')}`).join(', '),
			]),
		),
		{
			'function f(': 'no place: setup script js, TS1005 twice: setup script js',
			'function f(a': 'no place: setup script js, TS1005 twice: setup script js',
			'function f(a =': 'no place: setup script js, TS1005 twice: setup script js',
			'function f(a = 1': 'no place: setup script js, TS1005 twice: setup script js',
			'switch (count) {': 'TS1130 twice: setup script js',
			do: 'no place: setup generic beside script js',
			'do {': 'no place: setup script js',
			'do { f': 'no place: setup script js',
			'do { f(': 'no place: setup script js, TS1005 twice: setup script js',
			'do { f()': 'no place: setup script js',
			'declare global { interface A {': 'TS1131 twice: setup generic beside script js',
			'class A { b = [': 'no place: setup script js',
			'class A { b = [1': 'no place: setup script js',
			'class A { b = [1]; c(': 'no place: setup script js, TS1005 twice: setup script js',
			'class A { b = [1]; c() {': 'no place: generic, TS1434 twice: generic',
			'class A { b = [1]; c() { f': 'no place: generic, TS1434 twice: generic',
			'class A { b = [1]; c() { f(': 'no place: generic, TS1434 twice: generic',
			'class A { b = [1]; c() { f()': 'no place: generic, TS1434 twice: generic',
			'f(() => { f(': 'TS1005 twice: generic',
			'f(() => { f({ a(': 'no place: setup generic beside script js',
			'f(() => { f({ a()': 'no place: setup generic beside script js',
			'f(() => { f({ a() {': 'no place: generic, TS1005 twice: generic',
			'f(() => { f({ a() { f': 'no place: generic, TS1005 twice: generic',
			'f(() => { f({ a() { f(': 'no place: generic, TS1005 twice: generic',
			'f(() => { f({ a() { f()': 'no place: generic, TS1005 twice: generic',
			'f(() => { f({ a() { f() } }': 'TS1005 twice: generic',
		},
	);
});

/** Whether the code of the template can read the variable `count` of the script. */
function knowsCount(component: string): boolean {
	const ts = loadTypeScript();
	const { text } = generate('Case.vue', component);
	const use = text.lastIndexOf('unwrap(count') + 'unwrap('.length;
	const file = ts.createSourceFile('code.ts', text, ts.ScriptTarget.ESNext, true);
	const find = (node: ts.Node): boolean =>
		node.pos <= use && use < node.end && (
			!!(node as Partial<ts.Block>).statements?.some(statement =>
				/^(export )?const count\b/.test(text.slice(statement.getStart(file), statement.end))
			)
			|| !!node.forEachChild(find)
		);
	return find(file);
}

interface ScriptCase {
	before: string;
	code: string;
	after: string;
	isJs?: boolean;
}

interface ReportedError {
	line: number;
	text: string;
}

/** The errors of each of the `cases`, with the lines of its script, and those of its code in a file of its own. */
function getErrors<T extends ScriptCase>(cases: readonly T[]): (T & Record<'component' | 'plain', ReportedError[]>)[] {
	const directory = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.syntax-errors-'));
	try {
		fs.writeFileSync(
			path.join(directory, 'tsconfig.json'),
			JSON.stringify({ extends: '../tsconfig.base.json', include: ['*'] }),
		);
		for (const [index, { before, code, after, isJs }] of cases.entries()) {
			fs.writeFileSync(path.join(directory, `Case${index}.vue`), `${before}\n${code}${after}`);
			// a module, as the script of a component is
			fs.writeFileSync(
				path.join(directory, `Case${index}Plain.${isJs ? 'js' : 'ts'}`),
				`export {};\n${code}${after.startsWith('\n') ? '\n' : ''}`,
			);
		}
		const { stdout } = runTsc(['-p', directory, '--runExternalCode', '--pretty', 'false', '--noCheck']);
		const reported = new Map<string, ReportedError[]>();
		// an error without a place in the component has a second line that says so
		for (
			const [, name, line, column, rest] of stdout.matchAll(
				/^.*?(Case\d+(?:Plain)?)\.\w+\((\d+),(\d+)\): error (.*(?:\r?\n +.*)*)/gm,
			)
		) {
			const isPlain = name!.endsWith('Plain');
			const linesBefore = isPlain ? 1 : cases[+name!.slice('Case'.length)]!.before.split('\n').length;
			const lineOfCode = +line! - linesBefore;
			reported.set(name!, [
				...reported.get(name!) ?? [],
				{ line: lineOfCode, text: `${lineOfCode},${column} ${rest}` },
			]);
		}
		return cases.map((case_, index) => ({
			...case_,
			component: reported.get(`Case${index}`) ?? [],
			plain: reported.get(`Case${index}Plain`) ?? [],
		}));
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
}
