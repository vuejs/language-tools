import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getUnusedExpectErrorMessage, unusedExpectErrorMessages } from '../lib/result/unusedExpectErrorMessages.js';

test('localizes unused expect-error diagnostics', () => {
	assert.strictEqual(getUnusedExpectErrorMessage('ja'), "'@vue-expect-error' ディレクティブが使用されていません。");
	assert.strictEqual(getUnusedExpectErrorMessage('zh-Hans'), '未使用的 "@vue-expect-error" 指令。');
	assert.strictEqual(getUnusedExpectErrorMessage('zh-Hant'), "未使用的 '@vue-expect-error' 指示詞。");
	assert.ok(getUnusedExpectErrorMessage('pt-PT').includes("'@vue-expect-error'"));
});

test('falls back to English for unsupported locales', () => {
	assert.strictEqual(getUnusedExpectErrorMessage('en-US'), "Unused '@vue-expect-error' directive.");
	assert.strictEqual(getUnusedExpectErrorMessage(undefined), "Unused '@vue-expect-error' directive.");
});

test('every locale names the Vue directive the user wrote', () => {
	const locales = Object.keys(unusedExpectErrorMessages);
	assert.ok(locales.length > 0);
	for (const locale of [undefined, ...locales]) {
		const message = getUnusedExpectErrorMessage(locale);
		assert.ok(message.includes('@vue-expect-error'));
		assert.ok(!message.includes('@ts-expect-error'));
	}
});
