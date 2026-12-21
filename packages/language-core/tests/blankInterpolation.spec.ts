import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createLanguage, createVueLanguagePlugin, forEachEmbeddedCode, getDefaultCompilerOptions } from '../index.js';

// The blanks of an interpolation being typed are its code, once: a mapping of more text covers the `}}` after them,
// which an edit of the formatter could then replace.
test('a blank interpolation is mapped to its blanks alone', () => {
	const language = createLanguage<string>(
		[createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), fileName => fileName)],
		new Map(),
		() => {},
	);
	const source = '<template>\n\t{{  }}\n\t{{\n\n\t}}\n</template>\n';
	const root = language.scripts.set('/Comp.vue', ts.ScriptSnapshot.fromString(source), 'vue')!.generated!.root;
	const codes = [...forEachEmbeddedCode(root)].filter(({ id }) => id.startsWith('template_inline_ts_'));
	assert.deepStrictEqual(
		codes.map(({ mappings: [mapping] }) =>
			source.slice(mapping!.sourceOffsets[0]!, mapping!.sourceOffsets[0]! + mapping!.lengths[0]!)
		),
		['  ', '\n\n\t'],
	);
});
