import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createComponentIdentities } from '../lib/mapper/componentIdentity.js';
import { generate } from './utils.ts';

// The mark of a component, by which it knows itself among its roots and a lookup knows where it has been, is in the
// declaration file of the component.
const mark = (content: string, fileName = '/project/src/Tree.vue') =>
	/; __VLS_self: '(\w+)' \}/.exec(generate(fileName, content).text)?.[1];

const component = (root: string, imports = '', body = '') =>
	`<script setup lang="ts">\n${imports}\n${body}\n</script>\n\n<template>\n\t${root}\n</template>\n`;

test('a component is marked when a component is among what its attributes fall through to', () => {
	assert.ok(mark(component('<Tree />')));
	assert.ok(mark(component('<X />', `import X from './Tree.vue';`)));
	assert.ok(mark(component('<X />', `import X from './Other.vue';`)));
	assert.ok(mark(component('<X />', `import { X } from 'library';`)));
	assert.ok(mark(component('<GlobalComponent />')));
	assert.ok(mark(component('<component :is="tag" />')));
	assert.ok(mark(component('<div v-if="a" /><X v-else />', `import X from './Other.vue';`, 'const a = true;')));
	assert.ok(mark(component('<div><X v-bind="$attrs" /></div>', `import X from './Other.vue';`)));

	// only elements: nothing leads back through it, and its declaration is as it was
	assert.strictEqual(mark(component('<div />')), undefined);
	assert.strictEqual(mark(component('<div v-if="a" /><a v-else />', '', 'const a = true;')), undefined);
	// not a root
	assert.strictEqual(mark(component('<div><X /></div>', `import X from './Other.vue';`)), undefined);
});

test('the mark of a generic component is beside its link, in what its setup returns', () => {
	const { text } = generate(
		'/project/src/Tree.vue',
		`<script setup lang="ts" generic="T">\nimport X from './Other.vue';\n</script>\n\n<template>\n\t<X />\n</template>\n`,
	);
	assert.match(text, /\t__VLS_ft: [^\n]+\n(?:\t__VLS_ftReq: [^\n]+\n)?\t__VLS_self: '\w+';?\n\}/);
});

test('the mark is the same after an edit, and no two files have the same', () => {
	const imports = `import X from './Other.vue';`;
	const expected = mark(component('<X />', imports));
	assert.strictEqual(mark(component('<X />', `${imports}\nimport { ref } from 'vue';`)), expected);
	assert.strictEqual(
		mark(component('<Y id="x" >{{ 1 }}</Y>', `import Y from './Else.vue';`, `const a = 1;`)),
		expected,
	);

	// the same name, the same imports and the same roots, in another folder
	const marks = [
		expected,
		mark(component('<X />', imports), '/project/src/admin/Tree.vue'),
		mark(component('<X />', imports), '/project/src/admin/other/Tree.vue'),
		mark(component('<X />', imports), '/other/src/Tree.vue'),
		mark(component('<X />', imports), '/project/src/tree.vue'),
	];
	assert.ok(marks.every(Boolean));
	assert.strictEqual(new Set(marks).size, marks.length);
});

test('what names a component is the same on every machine for a package that can be published, and of no other file', () => {
	const files: Record<string, string> = {
		'/home/a/library/package.json': `{ "name": "library", "version": "1.2.3" }`,
		'/builds/b/package.json': `{ "name": "library", "version": "1.2.3" }`,
		// a `package.json` that names no package
		'/builds/b/src/package.json': `{ "type": "module" }`,
		'/app/package.json': `{ "name": "other-library", "version": "1.2.3" }`,
		'/next/package.json': `{ "name": "library", "version": "2.0.0" }`,
		'/home/a/app/package.json': `{ "name": "app", "version": "0.0.0", "private": true }`,
		'/home/a/admin/package.json': `{ "name": "app", "version": "0.0.0", "private": true }`,
		'/home/a/broken/package.json': `{`,
	};
	const identity = createComponentIdentities(fileName => files[fileName]);

	// where a library was built does not show
	assert.strictEqual(identity('/home/a/library/src/Button.vue'), 'library@1.2.3/src/Button.vue');
	assert.strictEqual(identity('/builds/b/src/Button.vue'), 'library@1.2.3/src/Button.vue');
	assert.strictEqual(identity('C:\\builds\\b\\src\\Button.vue').startsWith('C:/'), true);
	// two libraries built in the same place, two versions of one, two files of one
	const published = [
		identity('/home/a/library/src/Button.vue'),
		identity('/app/src/Button.vue'),
		identity('/next/src/Button.vue'),
		identity('/home/a/library/src/form/Button.vue'),
	];
	assert.strictEqual(new Set(published).size, published.length);
	// a private package, or none, is not read from a declaration file elsewhere: the path names its files, also
	// where two of them have the same name and version
	assert.strictEqual(identity('/home/a/app/src/Button.vue'), '/home/a/app/src/Button.vue');
	assert.strictEqual(identity('/home/a/admin/src/Button.vue'), '/home/a/admin/src/Button.vue');
	assert.strictEqual(identity('/home/a/broken/src/Button.vue'), '/home/a/broken/src/Button.vue');
	assert.strictEqual(identity('/nowhere/Button.vue'), '/nowhere/Button.vue');
});
