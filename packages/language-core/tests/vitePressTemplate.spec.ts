import { createSourceScript, forEachEmbeddedCode, getMappings } from '@volar/language-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, isInTemplate } from '../index.js';

// The template of a VitePress page is the page around its blocks: editor features that ask whether an offset is
// in the template need its range and its content offset.
test('the template of a VitePress page covers the page', () => {
	const options = getDefaultCompilerOptions();
	options.vitePressExtensions = ['.md'];
	const source = `# Hello {{ count }}

<script setup>
import { ref } from 'vue'
const count = ref(0)
</script>

<button @click="count++">{{ count + 1 }}</button>
`;
	const root = createSourceScript([createVueLanguagePlugin(ts, {}, options)], {
		id: '/page.md',
		fileName: '/page.md',
		snapshot: ts.ScriptSnapshot.fromString(source),
	})!.generated!.root;
	const { template } = (root as any).ir;

	assert.strictEqual(template.startTagEnd, 0);
	assert.strictEqual(template.endTagStart, source.length);
	assert.strictEqual(template.content.length, source.length);

	// the content offset of the template is the source offset
	const offset = source.indexOf('count + 1');
	const node = template.ast.children.find((child: any) => child.loc.source.includes('count + 1'));
	assert.ok(node.loc.start.offset <= offset && offset < node.loc.end.offset);
	assert.strictEqual(template.content.slice(offset, offset + 'count + 1'.length), 'count + 1');
	const script = [...forEachEmbeddedCode(root)].find(code => code.id.startsWith('script_'))!;
	assert.ok(getMappings(script).some(mapping => mapping.sourceOffsets.includes(offset)));

	// the blocks of the page are not in the template
	assert.ok(isInTemplate((root as any).ir, offset));
	assert.ok(isInTemplate((root as any).ir, source.indexOf('count }}')));
	assert.ok(!isInTemplate((root as any).ir, source.indexOf('count = ref')));
});
