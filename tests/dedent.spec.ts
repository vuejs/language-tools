import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dedent } from './dedent.ts';

test('dedent removes the common indentation and the first and last line break', () => {
	assert.strictEqual(
		dedent`
			a
				b

			c
		`,
		'a\n\tb\n\nc',
	);
});

test('dedent keeps a trailing line break written as an empty last line', () => {
	assert.strictEqual(
		dedent`
			a

		`,
		'a\n',
	);
});

test('dedent keeps whitespace inside the value, so a difference there still fails', () => {
	assert.notStrictEqual(
		dedent`
			a  b
				c
		`,
		'a b\n\tc',
	);
	assert.notStrictEqual(
		dedent`
			a
			  b
		`,
		'a\n\tb',
	);
	// a trailing space is written escaped: the formatter removes trailing whitespace in template literals
	assert.notStrictEqual(
		dedent`
			a\u0020
		`,
		'a',
	);
	assert.throws(() =>
		assert.strictEqual(
			dedent`
				a
				  b
			`,
			'a\n b',
		)
	);
});

test('dedent rejects a literal without the leading and trailing line', () => {
	assert.throws(() => dedent`a`);
	assert.throws(() =>
		dedent`
		a`
	);
	assert.throws(() =>
		dedent`a
	`
	);
});
