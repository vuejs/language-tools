import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAssetKeys, getAssetName } from '../lib/names.js';

test('a template name searches the keys that resolveAsset of Vue searches, in order', () => {
	assert.deepStrictEqual(getAssetKeys('my-dir'), ['my-dir', 'myDir', 'MyDir']);
	assert.deepStrictEqual(getAssetKeys('focus'), ['focus', 'Focus']);
});

test('the template name of a key resolves back to the key', () => {
	for (const key of ['myDir', 'MyDir', 'kebab-dir', 'focus', 'ABC', 'my-Dir', 'my_dir']) {
		assert.ok(getAssetKeys(getAssetName(key)).includes(key));
	}
});
