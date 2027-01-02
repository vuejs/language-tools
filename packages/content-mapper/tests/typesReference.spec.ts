import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveVueCompilerOptions } from '../lib/options/compilerOptions.js';
import { generate } from './utils.ts';

const typesRoot = '/project/node_modules/@vue/content-mapper/types';

function getTypesReference(fileName: string) {
	const options = resolveVueCompilerOptions(() => undefined, '/project', { target: 99, typesRoot });
	const { text } = generate(fileName, '<template></template>', options);
	return text.match(/<reference types="(.*)\/template-helpers\.d\.ts"/)![1];
}

test('refers to the types by a path relative to the file', () => {
	assert.strictEqual(getTypesReference('/project/src/App.vue'), '../node_modules/@vue/content-mapper/types');
});

// Relative to that name it would be a path from the current directory of the process, in which TypeScript need not look.
test('refers to the types by their absolute path in a document that is not on disk', () => {
	assert.strictEqual(getTypesReference('^/untitled/ts-nul-authority/project/src/New.vue'), typesRoot);
});
