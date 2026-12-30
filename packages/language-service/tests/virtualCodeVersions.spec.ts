import {
	createLanguage,
	createLanguageService,
	createUriMap,
	type SourceScript,
	type VirtualCode,
} from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions, type VueCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, type LanguageService, type VueVirtualCode } from '../index.js';
import { setScriptVersion } from '../lib/virtualCodeQueries.js';

const createPlugin = (format: VueCompilerOptions['format']) =>
	createVueLanguagePlugin<URI>(loadTypeScript(), { ...getDefaultCompilerOptions(), format }, ({ path }) => path);
const plugins = { sfc: createPlugin('sfc'), vitepress: createPlugin('vitepress') };
const uri = URI.file('/a.vue');

const sources = {
	setup: `<script setup lang="ts" generic="T extends string">
import Comp from './Comp.vue';
defineProps<{ a: T }>();
const color = 'red';
</script>

<template>
	<Comp v-if="color" :title="a" class="foo bar" style="color: red" @click="color = a">{{ a.length }}</Comp>
	<slot name="x" :a="color" />
</template>

<style scoped lang="scss" module="m">
.foo { color: v-bind(color); .bar { margin: 0 } }
</style>
`,
	options: `<!-- @strictTemplates true -->
<template lang="pug">
div(style="color: red") {{ a }}
</template>

<script>
export default { data: () => ({ a: 1 }) };
</script>

<script setup>
const b = 1;
</script>

<style src="./a.css"></style>
<style>
@import './b.css';
.a {}
</style>

<i18n lang="json">
{ "a": "b" }
</i18n>
`,
};

// What closes or opens a block, an element, an attribute, a string, a comment or an expression.
const fragments =
	('</template>|<template>|</script>|</style |</STYLE>|<style scoped>.a{}</style>|<i18n>|</i18n>|<div>|</div>|'
		+ '<!--|-->|{{|}}|"|\'|<|>|/|{|}|(|)|:a="b"|v-for="x in y"|style="top: 0"|lang="ts"|pug|const z = 1;|&amp;|foo|a|.|=| |\n|\r\n')
		.split('|');

function createRandom(seed: number) {
	return (count: number) => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return (seed >> 8) % count;
	};
}

const generate = (text: string, old?: VueVirtualCode, plugin = plugins.sfc) =>
	old
		? plugin.updateVirtualCode!(uri, old, stringToSnapshot(text))!
		: plugin.createVirtualCode!(uri, 'vue', stringToSnapshot(text))!;

/** All that a request can read of a version, but for the plugins and options it was generated with. */
function read({ snapshot, ir, scriptAnalysis, embeddedCodes, mappings }: VueVirtualCode) {
	const analysis = Object.entries(scriptAnalysis).map(([name, get]) => name === 'getResolvedOptions' || [name, get()]);
	return { text: getText(snapshot), ir, analysis, embeddedCodes: embeddedCodes.map(readCode), mappings };
}

/** Of the blocks that the analysis holds, only the names are read. */
function print({ analysis, ...all }: ReturnType<typeof read>) {
	return printJson(all, false) + printJson(analysis, true);
}

function printJson(all: unknown, isInAnalysis: boolean) {
	const read = new Set<unknown>();
	return JSON.stringify(all, (key, value) => {
		if (typeof value !== 'object' || !value) {
			return typeof value === 'symbol' ? 'symbol' : value;
		}
		if (typeof value.forEachChild === 'function') {
			return [value.kind, value.pos, value.end, value.sourceFile?.text ?? value.text];
		}
		if (key === 'parent' && read.has(value)) {
			return;
		}
		if (isInAnalysis && 'blanks' in value) {
			return value.name;
		}
		if (key === 'blockScopes') {
			return [...value.values()];
		}
		read.add(value);
		return value instanceof Map || value instanceof Set ? [...value] : value;
	});
}

function readCode({ id, languageId, snapshot, mappings, embeddedCodes }: VirtualCode): unknown {
	return { id, languageId, text: getText(snapshot), mappings, embeddedCodes: embeddedCodes?.map(readCode) };
}

function getText(snapshot: VirtualCode['snapshot']) {
	return snapshot.getText(0, snapshot.getLength());
}

for (
	const [name, source, plugin] of [
		['setup', sources.setup, plugins.sfc],
		['options', sources.options, plugins.sfc],
		['a VitePress page', `# {{ a }}\n\n${sources.setup}`, plugins.vitepress],
	] as const
) {
	test(`any edit gives the version that the new text gives on its own, and leaves the old one as it was: ${name}`, () => {
		for (let round = 0; round < 6; round++) {
			const random = createRandom(round);
			let text: string = source;
			let code = generate(text, undefined, plugin);
			const edits: string[] = [];
			for (let i = 0; i < 5; i++) {
				const start = random(text.length + 1);
				const length = random(3) ? 0 : Math.min(random(12), text.length - start);
				const fragment = fragments[random(fragments.length)]!;
				edits.push(JSON.stringify([start, length, fragment]));
				text = text.slice(0, start) + fragment + text.slice(start + length);
				const old = code;
				const oldRead = read(old);
				const oldContent = print(oldRead);
				code = generate(text, old, plugin);
				const message = `round ${round}, edits ${edits.join(' ')}`;
				assert.strictEqual(print(read(code)), print(read(generate(text, undefined, plugin))), message);
				assert.strictEqual(print(read(old)), oldContent, `old version, ${message}`);
				assert.strictEqual(print(oldRead), oldContent, `what was read of it before, ${message}`);
			}
		}
	});
}

test('an edit keeps the parts it does not change', () => {
	const old = generate(sources.setup);
	const code = generate(sources.setup.replace('margin: 0', 'margin: 1'), old);
	assert.notStrictEqual(code.ir.styles[0]!.content, old.ir.styles[0]!.content);
	assert.strictEqual(code.ir.template!.ast, old.ir.template!.ast);
	assert.strictEqual(code.ir.scriptSetup!.ast, old.ir.scriptSetup!.ast);
});

test('a version is gone when no request reads it', async () => {
	setFlagsFromString('--expose-gc');
	const scripts = createUriMap<SourceScript<URI>>();
	const language = createLanguage<URI>([plugins.sfc], scripts, () => {});
	const service: LanguageService = createLanguageService(language, [], { workspaceFolders: [] });
	const roots: WeakRef<VirtualCode>[] = [];
	for (let i = 0; i < 5; i++) {
		const snapshot = stringToSnapshot(sources.setup + '\n'.repeat(i));
		setScriptVersion(service.context, scripts, uri, { languageId: 'vue', snapshot });
		roots.push(new WeakRef(scripts.get(uri)!.generated!.root));
	}
	// a `WeakRef` keeps its target until the job that made it is over
	await new Promise(resolve => setTimeout(resolve));
	runInNewContext('gc')();
	assert.deepStrictEqual(roots.map(ref => !!ref.deref()), [false, false, false, false, true]);
	setScriptVersion(service.context, scripts, uri, undefined);
	assert.strictEqual(scripts.get(uri), undefined);
});
