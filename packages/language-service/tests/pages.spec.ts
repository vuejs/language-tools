import { createLanguage, createLanguageService, createUriMap, type SelectionRange } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';
import { scriptFormatter } from './utils/scriptFormatter.ts';

const vitepress = `---
title:   Page
---

# Title   {{ msg   }}

<div   class="outer">

  text \`inline   <b>\`

\`\`\`html
<p>
<a>code</a></p>
\`\`\`

<span   id="s">{{ msg   }}</span>
</div>

<<< @/snippet.js

<script   setup lang="ts">
const msg   = '\`\`\`' + 1 + '\`\`\`'
</script>

<style>
.outer   { color: red }
</style>
`;
const petiteVue = `<!DOCTYPE html>
<style>
p   { color: red }
</style>
<div   v-scope="{ a:   1 }">
<script   src="https://unpkg.com/petite-vue"></script>
<p>{{ a   }}</p>
</div>
<script   type="module">
const b   = 1
</script>
`;

for (
	const [format, languageId, source] of [['vitepress', 'markdown', vitepress], [
		'petite-vue',
		'html',
		petiteVue,
	]] as const
) {
	describe(`${format} page`, () => {
		const uri = URI.parse('file:///page');
		const plugin = createVueLanguagePlugin<URI>(
			loadTypeScript(),
			{ ...getDefaultCompilerOptions(), format },
			({ path }) => path,
		);
		const language = createLanguage([plugin], createUriMap(false), () => {});
		const service = createLanguageService(
			language,
			createVueLanguageServicePlugins(undefined, scriptFormatter),
			createTestEnvironment(() => ({})),
		);
		const snapshot = stringToSnapshot(source);
		language.scripts.set(uri, snapshot, languageId);
		const document = service.context.documents.get(uri, languageId, snapshot);

		async function formatted(text?: string) {
			const range = text === undefined ? undefined : {
				start: document.positionAt(source.indexOf(text)),
				end: document.positionAt(source.indexOf(text) + text.length),
			};
			const edits = await service.getDocumentFormattingEdits(
				uri,
				{ insertSpaces: true, tabSize: 2 },
				range,
				undefined,
			);
			// Volar.js gives one edit of the whole document, if any
			assert.ok(!edits || edits.length === 1 && document.getText(edits[0]!.range) === source);
			return edits?.[0]!.newText ?? source;
		}

		test('formatting changes only white space', async () => {
			const result = await formatted();
			assert.strictEqual(result.replace(/\s+/g, ''), source.replace(/\s+/g, ''));
			// that of the script and the style
			assert.ok(result.includes(format === 'vitepress' ? 'const msg = ' : 'const b = 1'));
			assert.match(result, /\{\n\s+color: red/);
		});

		for (const line of source.split('\n').filter(line => line)) {
			test(`formatting \`${line}\` changes no other line`, async () => {
				const start = source.indexOf(line);
				const result = await formatted(line);
				assert.strictEqual(result.slice(0, start), source.slice(0, start));
				assert.strictEqual(
					result.slice(result.length - (source.length - start - line.length)),
					source.slice(start + line.length),
				);
				assert.strictEqual(result.replace(/\s+/g, ''), source.replace(/\s+/g, ''));
			});
		}

		if (format === 'vitepress') {
			test('a selection grows from a code block to the elements around it', async () => {
				const selected: string[] = [];
				const [first] = await service.getSelectionRanges(uri, [document.positionAt(source.indexOf('code</a>'))]) ?? [];
				for (let range: SelectionRange | undefined = first; range; range = range.parent) {
					selected.push(document.getText(range.range));
				}
				assert.ok(selected.some(text => text.startsWith('<div') && text.endsWith('</div>')), JSON.stringify(selected));
				assert.strictEqual(selected.at(-1), source);
			});
		}
		else {
			test('a script that is not checked has a warning', async () => {
				const uri = URI.parse('file:///scripts');
				language.scripts.set(uri, stringToSnapshot('<script>a</script>\n<script>b</script>\n'), languageId);
				const diagnostics = (await service.getDiagnostics(uri)).filter(({ code }) => code === 'unchecked-script');
				assert.partialDeepStrictEqual(diagnostics, [{ severity: 2, range: { start: { line: 0 }, end: { line: 0 } } }]);
				assert.strictEqual(diagnostics.length, 1);
			});
		}
	});
}
