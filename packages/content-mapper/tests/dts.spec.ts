import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot, runTsc } from './utils.ts';

defineDtsEmitTests('component-meta', ['**/*.tsx']);
// #6351: the declaration names the element type of a template ref itself, not an alias of the generated code, which a
// consumer of the declaration does not have; the template types are in the declaration where a type of the component
// names its slots, as its JSX children do, or its template refs, as its `$refs` does with `inferComponentDollarRefs`
defineDtsEmitTests('dts/jsx-slots', [], emitted => {
	const text = emitted.get('template-ref.d.vue.ts')!;
	assert.ok(text.includes('container: HTMLDivElement;'));
	assert.ok(!text.includes('__VLS_Elements'));
	// the children prop of `jsxSlots` is declared in the scope of the generated code, where a declaration has no name
	// for it: it prints the slots that the template gives at each of the two places that read the props, besides
	// `SlotsType`
	assert.strictEqual(emitted.get('template-slots.d.vue.ts')!.match(/header\?:/g)?.length, 3);
});
defineDtsEmitTests('dts/js-script-setup', [], emitted => {
	// The declaration of a JS component writes the types that the one of its `lang="ts"` twin writes. JavaScript declares
	// no type at module scope that is not an export, so the alias that the twin intersects the component and its link
	// with is not for it: its export reads them as the two elements of a value.
	const withoutSpace = (text: string) => text.replace(/\s+/g, '');
	assert.strictEqual(
		withoutSpace(emitted.get('runtime-props.d.vue.ts')!).replace(
			/^declareconst__VLS_parts:\[(.*),(\{.*\})\];declareconst_default:\(typeof__VLS_parts\)\[0\]&\(typeof__VLS_parts\)\[1\];/,
			'declareconst_default:__VLS_helpers<$1,$2>;',
		),
		withoutSpace(emitted.get('runtime-props-ts.d.vue.ts')!.replace('type __VLS_helpers<C, F> = C & F;', '')),
	);
});
// The exported expression is no constructor, and its own code reads the slots: the type of the export reads the
// instance of the component, which was an error in the declaration (TS2344) for who reads it without `skipLibCheck`
defineDtsEmitTests('dts/options-not-constructor', [], (_emitted, errors) => {
	assert.deepStrictEqual(errors, []);
});
// #6503: the parent has a template ref to a child whose props and emits are interfaces that the child does not export;
// the declaration of the parent writes what its type reads of the template, not the refs, which name those interfaces
defineDtsEmitTests('dts/template-ref-private-types');
// Each wrapper takes the props of the component that it wraps by its type. The declaration of the wrapper names that
// type as the source writes it: written out, it would hold the declaration of every level below, and the props that the
// wrapped component had when the wrapper was built. What a component exposes has the types that the values have at the
// call of `defineExpose`.
defineDtsEmitTests('dts/macros', [], emitted => {
	const [first, second, third] = [1, 2, 3].map(level => emitted.get(`Wrapper${level}.d.vue.ts`)!);
	assert.ok(Math.max(second!.length, third!.length) < first!.length + 50);
	assert.match(emitted.get('NarrowedExpose.d.vue.ts')!, /\{\s*checked: string;\s*assigned: string;\s*\}/);

	const consumer = `import type { ComponentProps } from 'vue-component-type-helpers';
import Wrapper3 from './Wrapper3.vue';
export const added: ComponentProps<typeof Wrapper3>['added'] = 1;
`;
	const button = emitted.get('Button.d.vue.ts')!;
	const update = button.replace('label?: string;', '$& added?: number;');
	assert.notStrictEqual(update, button);
	assert.match(
		checkDeclarations(new Map([...emitted, ['consumer.ts', consumer]])).join('\n'),
		/^consumer\.ts\(3,\d+\): error TS2339: Property 'added' does not exist/,
	);
	assert.deepStrictEqual(
		checkDeclarations(new Map([...emitted, ['Button.d.vue.ts', update], ['consumer.ts', consumer]])),
		[],
	);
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
	assertEmitted?: (emitted: Map<string, string>, errors: string[]) => void,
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
				// with the marks of the components as they are: made of the name of the test workspace and the path in it,
				// they are the same wherever the repository is checked out (`selfMark.spec.ts`)
				const text = fs.readFileSync(path.join(outDir, file), 'utf8');
				emitted.set(file, text);
				t.assert.snapshot(text, { serializers: [value => value] });
			}

			assertEmitted?.(emitted, assertSelfContained(emitted));
		}
		finally {
			fs.rmSync(outDir, { recursive: true, force: true });
			fs.rmSync(sidecar, { force: true });
		}
	});
}

// Global `__VLS_` helpers don't exist for .d.ts consumers,
// recheck each output as plain .ts so no `__VLS_` name dangles. Gives the errors of the outputs as that check prints
// them.
function assertSelfContained(emitted: Map<string, string>): string[] {
	const checkFiles = new Map<string, string>();
	for (const [file, text] of emitted) {
		assert.ok(!text.includes('/// <reference'));
		const exportedInternals = text.split('\n').filter(line => /^export\b(?!\s+default\b).*\b__VLS_/.test(line));
		assert.deepStrictEqual(exportedInternals, [], file);
		// no `.d.` in the name: TypeScript takes `x.d.<extension>.ts` for a declaration, which `skipLibCheck` skips
		checkFiles.set(file.replace(/\.d\.(?:[^./]+\.)?ts$/, '') + '.check.ts', text);
	}
	const errors = checkDeclarations(checkFiles);
	const danglingReferences = errors.filter(message => /Cannot find (name|namespace) '__VLS_/.test(message));
	assert.deepStrictEqual(danglingReferences, []);
	return errors;
}

/** The errors that TypeScript alone, without the content mapper, gives for `files`. */
function checkDeclarations(files: Map<string, string>): string[] {
	// inside the repository, so that `vue` resolves as it does for the emitted declarations
	const checkDir = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.dts-check-'));
	try {
		for (const [file, text] of files) {
			fs.mkdirSync(path.dirname(path.join(checkDir, file)), { recursive: true });
			fs.writeFileSync(path.join(checkDir, file), text);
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
					// the declaration of `x.vue` is `x.d.vue.ts`
					allowArbitraryExtensions: true,
				},
				files: [...files.keys()],
			}),
		);
		const result = runTsc(['-p', checkDir, '--pretty', 'false']);
		return (result.stdout + result.stderr).split('\n')
			.filter(message => /error TS\d+/.test(message))
			.map(message => message.replace(/^.*\.dts-check-[^/\\]*[/\\]/, ''));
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
