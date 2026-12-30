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
		'type arguments that stay in their call': [
			`const style = useCssModule<{ a: string | }>('a');`,
			`const ref = useTemplateRef<{ a: string | }>('a');`,
		],
	};
	const script: Record<string, string[]> = {
		'the options of <script>': [
			`export default { props: { a: 1 + } };`,
			`export default { data() { return { a: [1, , 2] b: 1 } } };`,
		],
	};
	for (const [tag, groups] of [[`<script setup lang="ts">`, setup], [`<script lang="ts">`, script]] as const) {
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
