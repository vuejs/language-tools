import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createSourceScript, createVueLanguagePlugin, getDefaultCompilerOptions } from '../index.js';

const typesRoot = '/project/node_modules/@vue/language-core/types';

function getTypesReference(fileName: string) {
	const plugin = createVueLanguagePlugin(ts, {}, { ...getDefaultCompilerOptions(), typesRoot });
	const { root } = createSourceScript(
		[plugin],
		{ id: fileName, fileName, snapshot: ts.ScriptSnapshot.fromString('<template></template>') },
	).generated!;
	const { snapshot } = plugin.typescript!.getServiceScript(root)!.code;
	return snapshot.getText(0, snapshot.getLength()).match(/<reference types="(.*)\/template-helpers\.d\.ts"/)![1];
}

test('refers to the types by a path relative to the file', () => {
	assert.equal(getTypesReference('/project/src/App.vue'), '../node_modules/@vue/language-core/types');
});

// Relative to that name it would be a path from the current directory of the process, in which TypeScript need not look.
test('refers to the types by their absolute path in a document that is not on disk', () => {
	const fileName = '^/untitled/ts-nul-authority/project/src/New.vue';
	assert.equal(path.isAbsolute(fileName), false);
	assert.equal(getTypesReference(fileName), typesRoot);
});
