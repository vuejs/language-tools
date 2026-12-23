import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSource } from './utils.ts';

// what the types alone know, like the members of an imported type, is not in it
for (
	const [code, expected] of [
		[`defineProps<{ a: string; 'b-c'?: number; d(): void }>()`, ['a', 'bC', 'd']],
		[`interface Base { a: string }\ninterface Props extends Base { b: string }\ndefineProps<Props>()`, ['a', 'b']],
		[`type Props = { a: string } & Partial<{ b: string }> & Imported\ndefineProps<Props>()`, ['a', 'b']],
		[`interface Props { a: { deep: string }; next?: Props }\ndefineProps<Props & Props>()`, ['a', 'next']],
		[`defineProps(['a', 'b-c'])`, ['a', 'bC']],
		[`withDefaults(defineProps<Shared>(), {})`, ['shared']],
		[`defineProps({ a: String, 'b-c': { type: Number } })`, ['a', 'bC']],
		[`defineModel();\ndefineModel<string>('title')`, ['modelValue', 'title']],
		[`const { a, b: c = 1, ...rest } = defineProps<Imported>()`, ['a', 'b']],
		[`const { a } = withDefaults(defineProps<Imported>(), {})`, ['a']],
		[
			`const props = defineProps<Imported>();\nconst { a } = toRefs(props);\nconst { b } = props;\nconst c = props.c;\n`
			+ `const d = toRef(props, 'd');\nconst e = other.e;\nconst { f } = toRefs(other);`,
			['a', 'b', 'c', 'd'],
		],
		[`const a = 1`, []],
	] as const
) {
	test(`the names of the props that the syntax shows in ${code.replaceAll('\n', ' ')}`, () => {
		const { analysis } = createSource(
			'/propNames.vue',
			`<script lang="ts">\nexport interface Shared { shared: string }\n</script>\n<script setup lang="ts">\n${code}\n</script>`,
		);
		assert.deepStrictEqual([...analysis.getPropNames()].sort(), expected);
	});
}
