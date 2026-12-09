import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { generate as generateCode } from './utils.ts';

function generate(source: string) {
	return generateCode('/Comp.vue', source);
}

// A generated declaration that follows other code on its line. The AST of TypeScript 7 has no parse diagnostics
// to read; the compiler checks the syntax of these sources in `test-workspace/tsc/#6346`.
const joinedDeclarationRE = /[^\s;{}(,] *(?:type|const|let|var|export default) (?:__VLS_|\{\} as)/;

// What the generated code holds between the given user text and the end of its line.
function restOfLine(text: string, userText: string) {
	const start = text.indexOf(userText);
	if (start === -1) {
		throw new Error(`${JSON.stringify(userText)} is not in the generated code`);
	}
	const end = start + userText.length;
	return text.slice(end, text.indexOf('\n', end));
}

describe('generated code starts on a new line after user text (#6346)', () => {
	const cases: [name: string, source: string, userTexts?: string[]][] = [
		[
			'script setup',
			`<script setup lang="ts">const a = 1</script>`,
			['const a = 1'],
		],
		[
			'script setup ending with a macro',
			`<script setup lang="ts">defineProps<{ msg: string }>()</script>`,
		],
		[
			'script setup ending with a line comment',
			`<script setup lang="ts">defineProps<{ msg: string }>() // note</script>`,
			['// note'],
		],
		[
			'script setup ending with a generated cast',
			`<script setup lang="ts">import { useTemplateRef } from 'vue'\nconst el = useTemplateRef('el')</script>`,
		],
		[
			'script setup in JS',
			`<script setup>const model = defineModel() // note</script>`,
			['// note'],
		],
		[
			'script',
			`<script lang="ts">const a = 1</script>`,
			['const a = 1'],
		],
		[
			'script before script setup',
			`<script lang="ts">const a = 1</script><script setup lang="ts">const b = 2</script>`,
			['const a = 1', 'const b = 2'],
		],
		[
			'script with a default export before script setup',
			`<script lang="ts">export default {}\nconst a = 1 // note</script><script setup lang="ts">const b = 2</script>`,
			['// note', 'const b = 2'],
		],
		[
			'import-only script setup',
			`<script setup lang="ts">import a from './a'</script>`,
			[`'./a'`],
		],
		[
			'import-only script setup after script',
			`<script lang="ts">export default {}</script><script setup lang="ts">import a from './a'</script>`,
			[`'./a'`],
		],
		[
			'import-only script setup with generic',
			`<script setup lang="ts" generic="T">import a from './a'</script>`,
			[`'./a'`],
		],
		[
			'leading directive in script setup after script',
			`<script lang="ts">export default {}</script><script setup lang="ts">\n// @ts-nocheck\nconst a = 1\n</script>`,
			['// @ts-nocheck'],
		],
		[
			'leading directive in script setup with generic',
			`<script setup lang="ts" generic="T">\n// @ts-nocheck\nconst a = 1\n</script>`,
			['// @ts-nocheck'],
		],
	];

	for (const [name, source, userTexts = []] of cases) {
		test(name, () => {
			const { text } = generate(source);
			assert.doesNotMatch(text, joinedDeclarationRE);
			for (const userText of userTexts) {
				assert.strictEqual(restOfLine(text, userText), '');
			}
		});
	}
});

test('user text continuing on the same line is not separated', () => {
	// The missing separator is an error of the source that the generated code has to keep.
	const { text } = generate(
		`<script lang="ts">export default {}</script><script setup lang="ts">import { ref } from 'vue'ref('')\n</script>`,
	);
	assert.notStrictEqual(restOfLine(text, `'vue'`), '');
});

test('the position after the added line break maps to the end of the block', () => {
	const statement = `import { b, a } from './a';`;
	const source = `<script setup lang="ts">${statement}</script>`;
	const { text, mappings } = generate(source);
	const end = text.indexOf(statement) + statement.length;
	assert.strictEqual(text[end], '\n');
	// TypeScript replaces or removes a statement together with its line break.
	assert.deepStrictEqual(
		mappings.filter(({ virtualStart }) => virtualStart === end + 1)
			.map(({ virtualEnd, originalStart, originalEnd }) => ({ virtualEnd, originalStart, originalEnd })),
		[{ virtualEnd: end + 1, originalStart: source.indexOf('</script>'), originalEnd: source.indexOf('</script>') }],
	);
});
