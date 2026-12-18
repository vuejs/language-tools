import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

// `test-workspace/fallthroughAttributes`: components whose attributes fall through to their root (`button.vue` to a
// `<button>`, `wrapper.vue` to `button.vue`, the generic pair alike, `is-with-component.vue` to one of several).
const imports = `
<script setup lang="ts">
import GenericWrapper from './generic-wrapper.vue';
import IsWithComponent from './is-with-component.vue';
import Link from './link.vue';
import Wrapper from './wrapper.vue';
</script>
`;

// The names offered are recorded in fallthroughAttributes.spec.ts.snapshot (`--test-update-snapshots` rewrites it):
// the props of the component, then the attributes of what it passes them to, level by level.
test('attribute names of a component whose attributes fall through', async t => {
	await snapshotAttributeNames(t, `<template><Wrapper | /></template>`);
});

test('attribute names of a generic component whose attributes fall through', async t => {
	await snapshotAttributeNames(t, `<template><GenericWrapper :items="[1]" | /></template>`);
});

test('attribute names of a component that falls through to one of several roots', async t => {
	await snapshotAttributeNames(t, `<template><IsWithComponent | /></template>`);
});

test('hover and definition of an attribute that falls through', async () => {
	const type = '(property) type?: "button" | "reset" | "submit" | undefined';
	assert.deepStrictEqual(
		await hoverAndDefinition(`<template><Wrapper tone="x" |type="submit" /></template>`),
		{ hover: type, definition: 'runtime-dom.d.ts' },
	);
	assert.deepStrictEqual(
		await hoverAndDefinition(`<template><GenericWrapper :items="[1]" |type="reset" /></template>`),
		{ hover: type, definition: 'runtime-dom.d.ts' },
	);
	assert.deepStrictEqual(
		await hoverAndDefinition(`<template><Wrapper @|click="() => {}" /></template>`),
		{ hover: '(property) onClick?: ((payload: PointerEvent) => void) | undefined', definition: 'runtime-dom.d.ts' },
	);
	assert.deepStrictEqual(
		await hoverAndDefinition(`<template><IsWithComponent |href="/x" /></template>`),
		// of one of several roots: of `<a>`, and of the `<a>` that `Link` renders
		{ hover: '(property) href?: string | undefined', definition: 'runtime-dom.d.ts' },
	);
});

test('attribute names, hover and definition of a component that says nothing of its attributes', async t => {
	// `link.vue` has no comment and no option: its attributes fall through to its `<a>`
	await snapshotAttributeNames(t, `<template><Link to="/x" | /></template>`);
	assert.deepStrictEqual(
		await hoverAndDefinition(`<template><Link to="/x" |hreflang="en" /></template>`),
		{ hover: '(property) hreflang?: string | undefined', definition: 'runtime-dom.d.ts' },
	);
});

async function snapshotAttributeNames(t: TestContext, template: string) {
	const { server, document, position } = await open(template);
	const completions = await server.vueserver.sendCompletionRequest(document.uri, position);
	await server.close(document.uri);
	// one name per line keeps a change of the list readable
	t.assert.snapshot(completions!.items.map(item => item.label).sort().join('\n'), { serializers: [value => value] });
}

async function hoverAndDefinition(template: string) {
	const { server, document, position } = await open(template);
	const params = { textDocument: { uri: document.uri }, position };
	const hover = await server.typescript('textDocument/hover', params);
	const definition = await server.typescript('textDocument/definition', params);
	await server.close(document.uri);
	const [location] = Array.isArray(definition) ? definition : [definition];
	return {
		hover: hover?.contents?.value,
		definition: (location?.targetUri ?? location?.uri)?.split('/').pop(),
	};
}

async function open(template: string) {
	const content = template + imports;
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/fallthroughAttributes/fixture.vue`).toString(),
		'vue',
		content.slice(0, offset) + content.slice(offset + 1),
	);
	return { server, document, position: document.positionAt(offset) };
}
