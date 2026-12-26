import { createLanguage as createLanguage24 } from '@volar/language-core-2.4';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createLanguage,
	createVueLanguagePlugin,
	FileMap,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
} from '../index.js';

// Published tools, as twoslash-vue, take `createLanguage` from this package: it has to give what that of Volar.js 2.4 gives.

const fileName = '/Comp.vue';
const versions = [
	`<script setup lang="ts">\nconst count = 1;\n</script>\n\n<template>\n\t<p>{{ count }}</p>\n</template>\n`,
	`<script setup lang="ts">\nconst count = 1;\n</script>\n\n<template>\n\t<p>{{ count + 1 }}</p>\n</template>\n`,
	`<script setup lang="ts">\nconst counter = 1;\n</script>\n\n<style>\na {}\n</style>\n`,
];

function createLanguages(sync: () => void = () => {}) {
	return [createLanguage, createLanguage24 as unknown as typeof createLanguage].map(create =>
		create<string>(
			[
				createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), id => id),
				{ getLanguageId: name => name.endsWith('.ts') ? 'typescript' : undefined },
			],
			new FileMap(true),
			sync,
		)
	);
}

test('a script has the codes and the mappings that it has in Volar.js 2.4, after each edit', () => {
	const languages = createLanguages();
	for (const text of versions) {
		const snapshot = ts.ScriptSnapshot.fromString(text);
		const [actual, expected] = languages.map(({ scripts, maps }) => {
			const script = scripts.set(fileName, snapshot)!;
			assert.strictEqual(scripts.get(fileName), script);
			assert.strictEqual(scripts.set(fileName, snapshot), script);
			return [...script.generated!.embeddedCodes.values()].map(code => {
				assert.strictEqual(scripts.fromVirtualCode(code), script);
				const map = maps.get(code, script);
				assert.deepStrictEqual([...maps.forEach(code)], [[script, map]]);
				return {
					id: code.id,
					text: code.snapshot.getText(0, code.snapshot.getLength()),
					locations: Array.from(text, (_, offset) => [...map.toGeneratedLocation(offset)].map(([offset]) => offset)),
				};
			});
		});
		assert.ok(actual!.length > 2);
		assert.deepStrictEqual(actual, expected);
		for (const { scripts } of languages) {
			const { root, embeddedCodes } = scripts.get(fileName)!.generated!;
			assert.deepStrictEqual([...embeddedCodes.values()], [...forEachEmbeddedCode(root)]);
		}
	}
});

test('a script that is deleted is gone, and one that no plugin takes has no code', () => {
	let synced = 0;
	for (const { scripts } of createLanguages(() => synced++)) {
		scripts.set(fileName, ts.ScriptSnapshot.fromString(versions[0]!));
		scripts.delete(fileName);
		assert.strictEqual(scripts.get(fileName), undefined);
		assert.strictEqual(scripts.set('/a.ts', ts.ScriptSnapshot.fromString(''))!.generated, undefined);
		assert.strictEqual(scripts.get('/a.ts')!.languageId, 'typescript');
	}
	assert.strictEqual(synced, 4);
});
