import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate } from './utils.ts';

// The mark by which a component knows itself among its roots is in the declaration file of the component.
const mark = (content: string, fileName = '/project/src/Tree.vue') =>
	/; __VLS_self: '(\w+)' \}/.exec(generate(fileName, content).text)?.[1];

const component = (root: string, imports = '', body = '') =>
	`<script setup lang="ts">\n${imports}\n${body}\n</script>\n\n<template>\n\t${root}\n</template>\n`;

test('a component is marked only when a root may be the component itself, by its name', () => {
	assert.ok(mark(component('<Tree />')));
	assert.ok(mark(component('<X />', `import X from './Tree.vue';`)));
	assert.ok(mark(component('<X />', `import X from '@/Tree.vue';`)));
	assert.ok(mark(component('<X />', `import X from '@/tree';`)));
	assert.ok(mark(component('<X />', `import { Tree as X } from '.';`)));
	assert.ok(mark(component('<Tree />', `import { Tree } from 'library';`)));
	assert.ok(mark(component('<component :is="Tree" />', `import { Tree } from 'library';`)));
	assert.ok(mark(component('<component :is="library.Tree" />', `import * as library from 'library';`)));
	assert.ok(mark(component('<component :is="tag" />', `import X from '@/Tree.vue';`, 'const tag = X;')));
	const index = '/project/src/tree-item/index.vue';
	assert.ok(mark(component('<X />', `import X from '@/tree-item/index.vue';`), index));
	assert.ok(mark(component('<X />', `import { TreeItem as X } from 'library';`), index));

	assert.strictEqual(mark(component('<div />')), undefined);
	assert.strictEqual(mark(component('<X />', `import X from './Other.vue';`)), undefined);
	assert.strictEqual(mark(component('<X />', `import X from '../Tree.vue';`)), undefined);
	assert.strictEqual(mark(component('<X />', `import X from '@/Other.vue';`)), undefined);
	assert.strictEqual(mark(component('<X />', `import { X } from 'library';`)), undefined);
	assert.strictEqual(mark(component('<GlobalComponent />')), undefined);
	assert.strictEqual(mark(component('<component :is="tag" />')), undefined);
	assert.strictEqual(mark(component('<component :is="tag" />', `import type { Tree } from './types';`)), undefined);
	assert.strictEqual(mark(component('<X />', `import X from '@/other/index.vue';`), index), undefined);
	// not a root
	assert.strictEqual(mark(component('<div><X /></div>', `import X from '@/Tree.vue';`)), undefined);
});

test('the mark is the same on every machine and after an edit', () => {
	const imports = `import X from '@/Tree.vue';`;
	const expected = mark(component('<X />', imports));
	assert.strictEqual(mark(component('<X />', imports), '/home/someone/else/Tree.vue'), expected);
	assert.strictEqual(mark(component('<X />', imports), 'C:/Users/someone/Tree.vue'), expected);
	assert.strictEqual(mark(component('<X />', `${imports}\nimport { ref } from 'vue';`)), expected);
	assert.strictEqual(mark(component('<X id="x" >{{ 1 }}</X>', imports, `const a = 1;`)), expected);
});

test('components of one name differ by the component of that name that they render', () => {
	const marks = [
		mark(component('<X />', `import X from '@/Tree.vue';`)),
		mark(component('<X />', `import X from 'library/Tree.vue';`)),
		mark(component('<Tree />', `import { Tree } from 'library';`)),
		mark(component('<Tree />', `import { Tree } from 'other-library';`)),
		mark(component('<component :is="a ? Tree : b" />', `import { Tree } from 'library';`)),
		mark(component('<component :is="b ? Tree : a" />', `import { Tree } from 'library';`)),
	];
	assert.ok(marks.every(Boolean));
	assert.strictEqual(new Set(marks).size, marks.length);
});
