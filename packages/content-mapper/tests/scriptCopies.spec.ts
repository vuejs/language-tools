import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completionFeatures, scriptFeatures } from '../lib/mappings/features.js';
import { addTextEnds, toSpanMappings } from '../lib/result/spanMappings.js';
import { generate } from './utils.ts';

// No native result is known to change with an empty copy here: hover, definition, references, highlights,
// completions and their import edits at the end of the block and at the export, and the diagnostics and code actions
// of the file, stay the same with one.
test('maps no empty copy of the user code at the end of a block that ends with its default export', () => {
	const content = `<script lang="ts">\nexport default {};</script>\n`;
	const blockEnd = content.indexOf('</script>');
	const { mappings } = generate('/Comp.vue', content);
	assert.deepStrictEqual(
		mappings.filter(({ virtualStart, virtualEnd, originalStart, originalEnd, features }) =>
			virtualStart === virtualEnd && originalStart === originalEnd && originalStart === blockEnd
			&& features === scriptFeatures
		),
		[],
	);
});

// The code of these components is in a function, and an import after other code is not, with the blanks and comments around
// it. TypeScript completes in the first copy of a place, and offers an auto import where the place in the generated code
// leads back to the source.
test('has each place around an import after other code in the setup function first', () => {
	const failures: string[] = [];
	const check = (startTag: string, parts: string[]) => {
		const content = `${startTag}\n${parts.join('')}</script>`;
		const { text, mappings: segments } = generate('/Comp.vue', content);
		const mappings = addTextEnds(toSpanMappings(segments, text, content), content);
		const functionStart = text.indexOf('async ');
		const functionEnd = text.indexOf('import {', functionStart);
		const completing = mappings.filter(([, , , , , features]) => features & completionFeatures);
		// the offsets inside an import, a comment, or a macro, whose types leave the function too; without its `;`, the
		// import can go on at its end
		const inside = new Set<number>();
		let partStart = startTag.length + 1;
		const first = partStart + 1;
		for (const part of parts) {
			const partEnd = partStart + part.length;
			if (/^(?:import|\/|define|const \w+ = define)/.test(part)) {
				const isClosed = !/^(?:import.*[^;]|\/\/.*)$/.test(part);
				for (let offset = partStart + 1; offset < partEnd + (isClosed ? 0 : 1); offset++) {
					inside.add(offset);
				}
			}
			partStart = partEnd;
		}
		for (let offset = first; offset <= partStart; offset++) {
			if (inside.has(offset)) {
				continue;
			}
			const place = Math.min(
				...completing
					.filter(([, , start, length]) => start <= offset && offset <= start + length)
					.map(([virtualStart, , originalStart]) => virtualStart + offset - originalStart),
			);
			const back = mappings.find(([start]) => start === place)
				?? mappings.find(([start, length]) => start < place && place < start + length);
			if (
				!(functionStart < place && place < functionEnd)
				|| !back || back[2] + place - back[0] !== offset
			) {
				failures.push(`${content.slice(Math.max(0, offset - 60), offset)}|${content.slice(offset, offset + 30)}`);
			}
		}
	};
	const generic = `<script setup lang="ts" generic="T">`;
	const beside = `<script lang="ts">export {};</script><script setup lang="ts">`;
	for (const [startTag, eol, indent] of [[generic, '\n', ''], [beside, '\n', '\t'], [generic, '\r\n', '  ']] as const) {
		const line = eol + indent;
		for (const semicolon of [';', '']) {
			const imported = `import {} from 'b'${semicolon}`;
			const befores = [[line], [eol, line], [' '], [line, '/* 1 */', ' '], [' ', '// 1', line]];
			const afters = [[], [' '], [' ', '// 2'], [' ', '/* 2 */'], ['/* 2 */', ' ', '/* 3 */', ' ', '// 4']];
			const betweens = [[line], [eol, line], [line, 'b();', line], ...semicolon ? [[' ']] : []];
			check(
				startTag,
				befores.flatMap(before =>
					afters.flatMap(after => [
						...['a();', ...before, imported, ...after, line],
						...betweens.flatMap(between => ['a();', ...before, imported, ...between, imported, ...after, line]),
					])
				),
			);
			for (const after of afters) {
				for (const end of [[], [eol], [line]]) {
					check(startTag, ['a();', line, imported, ...after, ...end]);
				}
			}
			for (
				const macro of [
					'defineProps<{ a?: string }>();',
					`defineProps({ a: String })${semicolon}`,
					'const props = defineProps<{ a?: string }>();',
					'const emit = defineEmits<{ a: [] }>();',
					'const model = defineModel<string>();',
					'const slots = defineSlots<{ a(): any }>();',
					'defineOptions({ inheritAttrs: false });',
					`defineExpose({ a: 1 })${semicolon}`,
				]
			) {
				check(startTag, ['a();', line, macro, line, imported, line, 'b();', line, imported, line, macro, line]);
				check(startTag, ['a();', line, imported, line, macro, line, imported]);
			}
		}
	}
	assert.deepStrictEqual(failures.slice(0, 10), [], `${failures.length} places`);
});
