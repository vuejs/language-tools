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

/** The syntax errors of the generated code that have a place in `source`, as an editor and `vue-tsc` report them. */
function getReportedErrors(source: string) {
	const sourceScript = createSourceScript([
		createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions()),
	], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(source),
	})!;
	const script = [...forEachEmbeddedCode(sourceScript.generated!.root)].find(code => code.id === 'script_ts')!;
	const map = getMapper(sourceScript, script);
	return getSyntaxErrors('/Comp.ts', script.text).flatMap(({ code, start, length }) => {
		const isReported = (data: VueCodeInformation) => shouldReportDiagnostics(data, undefined, code);
		for (const [sourceStart] of map.toSourceRange(start, start + length, true, isReported)) {
			return [{ code, start: sourceStart }];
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
	const ambient: Record<string, string[]> = {
		'`declare` in a generic component': [
			`declare const a: string | ;`,
			`declare let a: ;`,
			`declare const a: Array<string;`,
			`declare function a(b: ): void;`,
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
			[`<script setup lang="ts" generic="T">`, ambient],
			[`<script lang="ts">`, script],
		] as const
	) {
		for (const [name, codes] of Object.entries(groups)) {
			test(name, () => {
				for (const code of codes) {
					const expected = getSyntaxErrors('/plain.ts', `\n${code}\n`);
					assert.ok(expected.length, `${code} has a syntax error`);
					assert.deepStrictEqual(
						getReportedErrors(`${tag}\n${code}\n</script>\n`),
						expected.map(({ code, start }) => ({ code, start: tag.length + start })),
						code,
					);
				}
			});
		}
	}
});
