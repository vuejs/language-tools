import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getBaseNameWithoutExtension } from '../lib/names.js';

it('strips only the last extension from the file name, like @vue/compiler-core', () => {
	assert.strictEqual(getBaseNameWithoutExtension('/project/src/my-comp.vue'), 'my-comp');
	assert.strictEqual(getBaseNameWithoutExtension('/project/src/page.md'), 'page');
	assert.strictEqual(getBaseNameWithoutExtension('/project/src/page.vue.md'), 'page.vue');
	assert.strictEqual(getBaseNameWithoutExtension('C:/project/src/page.vue.md'), 'page.vue');
});
