import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot, runTsc } from './utils.ts';

let componentMetaEmitted: Map<string, string> | undefined;
defineDtsEmitTests('component-meta', ['**/*.tsx'], emitted => componentMetaEmitted = emitted);
// Open v4 bug (#6351): the declaration names the element type of a template ref through a global of the generated
// code, which a consumer of the declaration does not have.
test('content mapper declaration emit: the element type of a template ref is inlined', { expectFailure: true }, () => {
	const text = componentMetaEmitted!.get('template-refs/component.d.vue.ts');
	assert.ok(text!.includes('container: HTMLDivElement;'));
	assert.ok(!text!.includes('__VLS_Elements'));
});
defineDtsEmitTests('dts/jsx-slots');
defineDtsEmitTests('dts/js-script-setup', [], emitted => {
	// the codegen of a JS component declares only what its `lang="ts"` twin declares
	assert.strictEqual(emitted.get('runtime-props.d.vue.ts'), emitted.get('runtime-props-ts.d.vue.ts'));
});
defineDtsEmitTests('content-mapper-codegen/dts', [], emitted => {
	// the doc comment that the codegen plugin copies onto the export of the component
	assert.match(
		emitted.get('DocComment.d.vue.ts')!,
		/\/\*\* The doc comment of the component\. \*\/\n(declare const _default|export default)/,
	);
});

function defineDtsEmitTests(
	workspace: string,
	exclude: string[] = [],
	assertEmitted?: (emitted: Map<string, string>) => void,
) {
	test(`content mapper declaration emit: ${workspace}`, t => {
		const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-content-mapper-dts-'));
		const workspaceRoot = path.join(repositoryRoot, 'test-workspace', workspace);
		const sidecar = path.join(workspaceRoot, 'tsconfig.dts.json');
		try {
			fs.writeFileSync(
				sidecar,
				JSON.stringify(
					{
						extends: './tsconfig.json',
						include: ['**/*'],
						exclude,
					},
					undefined,
					'\t',
				) + '\n',
			);
			const result = runTsc([
				'-p',
				sidecar,
				'--runExternalCode',
				'--pretty',
				'false',
				'--emitDeclarationOnly',
				'--noEmit',
				'false',
				'--outDir',
				outDir,
			]);
			assert.strictEqual(result.status, 0, result.stdout + result.stderr);

			const outputs = readFilesRecursive(outDir)
				.map(file => path.relative(outDir, file).replaceAll('\\', '/'))
				.sort();
			assert.ok(outputs.length > 0);
			// recorded in dts.spec.ts.snapshot (`--test-update-snapshots` rewrites it): first the list of the output files,
			// then the text of each file in the order of that list, as raw text to keep it reviewable
			t.assert.snapshot(outputs);

			const emitted = new Map<string, string>();
			for (const file of outputs) {
				const text = fs.readFileSync(path.join(outDir, file), 'utf8');
				emitted.set(file, text);
				t.assert.snapshot(text, { serializers: [value => value] });
			}

			assertSelfContained(emitted);
			assertEmitted?.(emitted);
		}
		finally {
			fs.rmSync(outDir, { recursive: true, force: true });
			fs.rmSync(sidecar, { force: true });
		}
	});
}

// Global `__VLS_` helpers don't exist for .d.ts consumers,
// recheck each output as plain .ts so no `__VLS_` name dangles.
function assertSelfContained(emitted: Map<string, string>) {
	for (const [file, text] of emitted) {
		assert.ok(!text.includes('/// <reference'));
		const exportedInternals = text.split('\n').filter(line => /^export\b(?!\s+default\b).*\b__VLS_/.test(line));
		assert.deepStrictEqual(exportedInternals, [], file);
	}

	// inside the repository, so that `vue` resolves as it does for the emitted declarations
	const checkDir = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.dts-check-'));
	try {
		const checkFiles: string[] = [];
		for (const [outputFile, text] of emitted) {
			const checkFile = outputFile.slice(0, -'.d.ts'.length) + '.check.ts';
			fs.mkdirSync(path.dirname(path.join(checkDir, checkFile)), { recursive: true });
			fs.writeFileSync(path.join(checkDir, checkFile), text);
			checkFiles.push(checkFile);
		}
		fs.writeFileSync(
			path.join(checkDir, 'tsconfig.json'),
			JSON.stringify({
				compilerOptions: {
					noEmit: true,
					skipLibCheck: true,
					target: 'esnext',
					module: 'esnext',
					moduleResolution: 'bundler',
				},
				files: checkFiles,
			}),
		);
		const result = runTsc(['-p', checkDir, '--pretty', 'false']);
		const danglingReferences = (result.stdout + result.stderr)
			.split('\n')
			.filter(message => /Cannot find (name|namespace) '__VLS_/.test(message));
		assert.deepStrictEqual(danglingReferences, []);
	}
	finally {
		fs.rmSync(checkDir, { recursive: true, force: true });
	}
}

function readFilesRecursive(dir: string): string[] {
	const result: string[] = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const filepath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			result.push(...readFilesRecursive(filepath));
		}
		else {
			result.push(filepath);
		}
	}
	return result;
}
