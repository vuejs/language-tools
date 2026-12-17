import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, type VueVirtualCode } from '../index.js';

const snapshot = ts.ScriptSnapshot.fromString('<template><div /></template>\n');

// The plugin of the language of one project. The plugins created with the same options share the virtual code of a
// file between the languages of their projects.
function createPlugin() {
	const plugin = createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), id => id);
	return {
		acquire: (id: string) => plugin.createVirtualCode!(id, 'vue', snapshot, {} as never)!,
		dispose: (id: string, code: VueVirtualCode) => plugin.disposeVirtualCode!(id, code),
	};
}

// The language of a project built after another takes over the code of the files they share, instead of generating it
// again, as long as a language uses it.
test('keeps the virtual code of a file shared until no language uses it', () => {
	const id = '/shared-virtual-code/shared.vue';
	const [a, b, c, d] = [createPlugin(), createPlugin(), createPlugin(), createPlugin()];
	const code = a.acquire(id);
	assert.ok(b.acquire(id) === code, 'b shares the code of a');

	a.dispose(id, code);
	assert.ok(c.acquire(id) === code, 'c shares the code that b still uses');

	b.dispose(id, code);
	c.dispose(id, code);
	assert.ok(d.acquire(id) !== code, 'd does not get the code that no language uses');
});

// A language may dispose a code that is not the shared code of its file: none is shared yet, or the shared one was
// generated after the language disposed its own.
test('does not count down the users of a shared code for a code that is not it', () => {
	const id = '/shared-virtual-code/never-acquired.vue';
	const [a, b, c] = [createPlugin(), createPlugin(), createPlugin()];
	const old = a.acquire(id);
	a.dispose(id, old);
	a.dispose(id, old);
	const code = b.acquire(id);
	assert.ok(code !== old, 'b does not get the code that no language uses');

	a.dispose(id, old);
	assert.ok(c.acquire(id) === code, 'c shares the code that b still uses');
});

test('drops a shared code once the languages that use it dispose it, after a code that is not it was disposed', () => {
	const id = '/shared-virtual-code/dropped.vue';
	const [a, b, c, d] = [createPlugin(), createPlugin(), createPlugin(), createPlugin()];
	const old = a.acquire(id);
	a.dispose(id, old);
	a.dispose(id, old);
	const code = b.acquire(id);
	assert.ok(c.acquire(id) === code, 'c shares the code of b');

	b.dispose(id, code);
	c.dispose(id, code);
	assert.ok(d.acquire(id) !== code, 'd does not get the code that no language uses');
});
