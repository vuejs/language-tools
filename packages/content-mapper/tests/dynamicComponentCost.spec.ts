import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot, runTsc } from './utils.ts';

const count = 40;

// The events of `<component :is="map[name]">` are read from every component that it can be. Where TypeScript compares
// all of them with each other, the types grow with the square of the number of components.
test('a listener on one of many components makes types for each of them once', () => {
	// inside the test workspace, so that `vue` and the content mapper resolve
	const directory = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.dynamic-component-cost-'));
	try {
		const names = Array.from({ length: count }, (_, i) => `C${i}`);
		for (const [i, name] of names.entries()) {
			fs.writeFileSync(
				path.join(directory, `${name}.vue`),
				`<script setup lang="ts">
defineEmits<{ pick: [v: number]; only${i}: [v: number]; 'update:x': [v: string]; close: []; change: [v: ${i}] }>();
</script>`,
			);
		}
		const config = path.join(directory, 'tsconfig.json');
		fs.writeFileSync(config, JSON.stringify({ extends: '../tsconfig.base.json', include: ['**/*'] }));

		const countTypes = (listener: string, codes: string[]) => {
			fs.writeFileSync(
				path.join(directory, 'main.vue'),
				`<script setup lang="ts">
${names.map(name => `import ${name} from './${name}.vue';`).join('\n')}
const map = { ${names.join(', ')} };
defineProps<{ name: keyof typeof map }>();
</script>

<template>
	<component :is="map[name]" ${listener} />
</template>`,
			);
			const { stdout } = runTsc(['-p', config, '--runExternalCode', '--pretty', 'false', '--extendedDiagnostics']);
			assert.deepStrictEqual([...stdout.matchAll(/error (\w+):/g)].map(match => match[1]), codes, stdout);
			return Number(/^Types:\s+(\d+)/m.exec(stdout)![1]);
		};

		const none = countTypes('', []);
		// the handlers are checked: they take a string, and the events give a number
		const ofAll = countTypes('@pick="(v: string) => v"', ['TS2322']);
		const ofOne = countTypes('@only0="(v: string) => v"', ['TS2322']);
		// 13 for an event that the props of all have, and 300 where the emits are read; 1050 before
		assert.ok((ofAll - none) / count < 50, `${none} types without a listener, ${ofAll} with one that all have`);
		assert.ok((ofOne - none) / count < 500, `${none} types without a listener, ${ofOne} with one that one has`);
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});
