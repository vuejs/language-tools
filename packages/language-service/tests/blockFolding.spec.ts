import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

test('the blocks of a component fold, and what is in them', async () => {
	const uri = URI.file('/a.vue');
	const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
	const host = createTestHost(() => plugin);
	const service = createLanguageService(
		host,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => ({})),
	);
	host.set(
		uri,
		`<script setup lang="ts">
const a = 1;
</script>

<template>
	<div>
		{{ a }}
	</div>
</template>

<style scoped>
.a {
	color: red;
}
</style>

<i18n>
{ "a": "b" }
</i18n>
`,
	);
	const ranges = await service.getFoldingRanges(uri) ?? [];
	assert.deepStrictEqual(
		ranges.map(({ startLine, endLine }) => [startLine, endLine]).sort(([a], [b]) => a! - b!),
		[[0, 1], [4, 7], [5, 6], [10, 13], [11, 12], [16, 17]],
	);
});
