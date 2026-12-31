import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { patchTypeScript } from '../out/patch-tsserver.js';

const languageServerDir = path.resolve(import.meta.dirname, '../../../packages/language-server');
const patch = path.resolve(import.meta.dirname, '../out/patch-tsserver.js');
const require = createRequire(import.meta.url);
const { launchServer }: typeof import('@typescript/server-harness') = createRequire(`${languageServerDir}/`)(
	'@typescript/server-harness',
);

const compilerOptions = { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true, types: [] };
const referenced = { ...compilerOptions, composite: true };
const aliases = { '@/*': ['./src/*'] };
// each test has a folder, so that it can share the server with the others
const files: Record<string, unknown> = {
	'tests/tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.test.json' }] },
	// no `outDir`: the output of each file is beside it
	'tests/tsconfig.app.json': { compilerOptions: referenced, include: ['src'] },
	'tests/tsconfig.test.json': {
		compilerOptions: referenced,
		include: ['test'],
		references: [{ path: './tsconfig.app.json' }],
	},
	'tests/src/App.vue': `<script lang="ts">
export interface Props { size: number }
export default {};
</script>
`,
	'tests/test/App.test.ts': `import type { Props } from '../src/App.vue';
export const props: Props = { size: 'large' };
`,

	'rename/ui/tsconfig.json': { compilerOptions: { ...referenced, outDir: 'dist' }, include: ['src'] },
	'rename/ui/src/Model.vue': `<script lang="ts">
export interface Model { field: number }
export default {};
</script>
`,
	'rename/ui/src/other.ts': `import type { Model } from './Model.vue';
export const other: Model = { field: 1 };
`,
	'rename/app/tsconfig.json': { compilerOptions, include: ['src'], references: [{ path: '../ui' }] },
	'rename/app/src/main.ts': `import type { Model } from '../../ui/src/Model.vue';
export const main: Model = { field: 2 };
`,

	'aliases/ui/tsconfig.json': {
		compilerOptions: { ...referenced, outDir: 'dist', paths: aliases },
		include: ['src'],
	},
	'aliases/ui/src/size.ts': `export type Size = 'small' | 'large';\n`,
	'aliases/ui/src/Button.vue': `<script lang="ts">
import type { Size } from '@/size';
export interface Props { size: Size }
export default {};
</script>
`,
	'aliases/app/tsconfig.json': {
		compilerOptions: { ...compilerOptions, paths: aliases },
		include: ['src'],
		references: [{ path: '../ui' }],
	},
	'aliases/app/src/main.ts': `import type { Props } from '../../ui/src/Button.vue';
export const props: Props = { size: 'medium' };
`,

	'only-vue/tsconfig.json': { compilerOptions, include: ['src'] },
	'only-vue/src/App.vue': '<template><div /></template>\n',

	'large/tsconfig.json': { compilerOptions, include: ['src'] },
	'large/src/main.ts': 'export {};\n',
	...Object.fromEntries(
		Array.from({ length: 7 }, (_, i) => [`large/src/Large${i}.vue`, `<!--${'-'.repeat(3 * 1024 * 1024)}-->\n`]),
	),

	'index/tsconfig.json': { compilerOptions: { ...compilerOptions, paths: aliases }, include: ['src'] },
	'index/src/components/Button.vue': '<template><button /></template>\n',
	'index/src/components/Button/index.ts': 'export const sizes = 1;\n',
	'index/src/pages/page.ts': 'console.log(sizes);\n',

	'imports/tsconfig.json': {
		compilerOptions: { ...compilerOptions, rewriteRelativeImportExtensions: true },
		include: ['src'],
	},
	'imports/src/Other.vue': '<template><div /></template>\n',
	'imports/src/folder/index.ts': 'export const inFolder = 1;\n',
	'imports/src/value.ts': 'export const value = 1;\n',
	'imports/src/main.ts': `import Other from './Other.vue';
import { inFolder } from './folder';
console.log(Other, inFolder, value);
`,

	'javascript/tsconfig.json': {
		compilerOptions: { ...compilerOptions, allowJs: true, checkJs: true },
		include: ['src'],
	},
	'javascript/src/size.ts': `export type Size = 'small' | 'large';\n`,
	'javascript/src/App.vue': `<script>
/** @type {Size} */
export const size = 'small';
export default {};
</script>
`,

	'syntax/src/main.ts': `export function double(value: number) {
	return value * 2;
}
`,
};

let workspace: string;
let seq = 0;

before(() => {
	workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-patch-tsserver-')));
	for (const [file, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(resolve(file)), { recursive: true });
		fs.writeFileSync(resolve(file), typeof content === 'string' ? content : JSON.stringify(content));
	}
});

after(() => {
	fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5 });
});

// the tsserver of the TypeScript that VS Code has, started as this extension makes VS Code start it
describe('the tsserver of a project', () => {
	const events: any[] = [];
	let server: import('@typescript/server-harness').Server;

	before(async () => {
		server = launch();
		server.on('event', event => events.push(event));
		await request(server, 'configure', { preferences: { importModuleSpecifierPreference: 'shortest' } });
	});

	after(() => server.kill());

	test('a test gets the types of a component from the project that it references', async () => {
		assert.deepStrictEqual(await diagnose('tests/test/App.test.ts'), [
			`Type 'string' is not assignable to type 'number'.`,
		]);
	});

	test('a rename reaches all files of a referenced project', async () => {
		await open(server, 'rename/app/src/main.ts');
		const { locs } = await request(server, 'rename', at('rename/app/src/main.ts', 'field'));
		assert.deepStrictEqual(locs.map(({ file }: any) => path.posix.relative(resolve('rename'), file)).sort(), [
			'app/src/main.ts',
			'ui/src/Model.vue',
			'ui/src/other.ts',
		]);
	});

	test('a component of a referenced project has the aliases of that project', async () => {
		assert.deepStrictEqual(await diagnose('aliases/app/src/main.ts'), [
			`Type '"medium"' is not assignable to type 'Size'.`,
		]);
	});

	test('a tsconfig can include only .vue files', async () => {
		await open(server, 'only-vue/src/App.vue');
		const reports = events.filter(({ event, body }) =>
			event === 'configFileDiag' && body.configFile === resolve('only-vue/tsconfig.json')
		);
		assert.deepStrictEqual(reports.map(({ body }) => body.diagnostics), [[]]);
	});

	test('more than 20 MB of .vue files do not switch the language service of a project off', async () => {
		await open(server, 'large/src/main.ts');
		const { languageServiceDisabled } = await request(server, 'projectInfo', {
			file: resolve('large/src/main.ts'),
			needFileNameList: false,
		});
		assert.strictEqual(languageServiceDisabled, false);
	});

	test('an import leaves "index" out although a component has the name of the folder', async () => {
		assert.deepStrictEqual(await getImportFixes('index/src/pages/page.ts', 'sizes'), [
			'Add import from "@/components/Button"',
		]);
	});

	// TypeScript reads its lists of extensions also to see whether a file writes them in its imports: `.vue` is not to be there
	test('a file that imports a component keeps the form of its other imports', async () => {
		assert.deepStrictEqual(await getImportFixes('imports/src/main.ts', 'value'), ['Add import from "./value"']);
		const edits = await request(server, 'getEditsForFileRename', {
			file: resolve('imports/src/main.ts'),
			oldFilePath: resolve('imports/src/folder'),
			newFilePath: resolve('imports/src/renamed'),
		});
		assert.deepStrictEqual(
			edits.flatMap(({ textChanges }: any) => textChanges.map(({ newText }: any) => newText)),
			['./renamed'],
		);
		// not TS2876 for the import of the component
		assert.deepStrictEqual(await diagnose('imports/src/main.ts'), [`Cannot find name 'value'.`]);
	});

	test('a type that a JavaScript component names in a comment is imported in the comment', async () => {
		assert.deepStrictEqual(await getImportFixes('javascript/src/App.vue', 'Size'), [
			`Change 'Size' to 'import('./size').Size'`,
		]);
	});

	async function diagnose(file: string): Promise<string[]> {
		await open(server, file);
		const diagnostics = await request(server, 'semanticDiagnosticsSync', { file: resolve(file) });
		return diagnostics.map(({ text }: any) => text);
	}

	async function getImportFixes(file: string, name: string) {
		await open(server, file);
		const { line, offset } = at(file, name);
		const fixes = await request(server, 'getCodeFixes', {
			file: resolve(file),
			startLine: line,
			startOffset: offset,
			endLine: line,
			endOffset: offset + name.length,
			errorCodes: [2304],
		});
		return fixes.map((fix: any) => fix.description);
	}
});

// it answers while the other one loads a project
test('the syntax server of VS Code answers, and does not hold a patched copy of TypeScript', async () => {
	const probe = resolve('probe.cjs'), report = resolve('report.txt'), file = 'syntax/src/main.ts';
	fs.writeFileSync(
		probe,
		`process.on('exit', () => {
	const { changeExtension } = require(${JSON.stringify(require.resolve('typescript-6/lib/typescript.js'))});
	require('node:fs').writeFileSync(${JSON.stringify(report)}, changeExtension('App.vue', '.d.ts'));
});
`,
	);
	const server = launch(['--serverMode', 'partialSemantic'], ['--require', probe]);
	try {
		await open(server, file);
		const outline = await request(server, 'navtree', { file: resolve(file) });
		assert.deepStrictEqual(outline.childItems.map(({ text }: any) => text), ['double']);
		const folds = await request(server, 'getOutliningSpans', { file: resolve(file) });
		assert.strictEqual(folds.length, 1);
		const hover = await request(server, 'quickinfo', at(file, 'double'));
		assert.strictEqual(hover.displayString, 'function double(value: number): number');
	}
	finally {
		await server.exitOrKill(10_000);
	}
	// what TypeScript itself says: to it `.vue` is not an extension
	assert.strictEqual(fs.readFileSync(report, 'utf8'), 'App.vue');
});

// any version of TypeScript whose tsserver loads `typescript.js`: before 5.5 it has a copy of its own
for (const name of fs.readdirSync(path.resolve(import.meta.dirname, '../../../node_modules'))) {
	if (!/^typescript(-|$)/.test(name)) {
		continue;
	}
	const { version }: { version: string } = require(`${name}/package.json`);
	const [major, minor] = version.split('.').map(Number) as [number, number];
	if (major < 5 || (major === 5 && minor < 5)) {
		continue;
	}
	test(`${name} (${version}) has the place of each edit`, () => {
		const source = fs.readFileSync(require.resolve(`${name}/lib/typescript.js`), 'utf8');
		// not `notStrictEqual`, which would print both
		assert.ok(patchTypeScript(source) !== source);
	});
}

function launch(args: string[] = [], execArgv: string[] = []) {
	return launchServer(
		require.resolve('typescript-6/lib/tsserver.js'),
		[
			...args,
			'--disableAutomaticTypingAcquisition',
			'--globalPlugins',
			'@vue/typescript-plugin',
			'--pluginProbeLocations',
			languageServerDir,
		],
		['--require', patch, ...execArgv],
	);
}

function open(server: import('@typescript/server-harness').Server, file: string) {
	return request(server, 'updateOpen', {
		openFiles: [{ file: resolve(file), fileContent: files[file], projectRootPath: workspace }],
	});
}

function at(file: string, name: string) {
	const content = files[file] as string;
	const lines = content.slice(0, content.indexOf(name)).split('\n');
	return { file: resolve(file), line: lines.length, offset: lines.at(-1)!.length + 1 };
}

function resolve(file: string) {
	return path.join(workspace, file).replaceAll('\\', '/');
}

async function request(
	server: import('@typescript/server-harness').Server,
	command: string,
	args: unknown,
): Promise<any> {
	const response = await server.message({ seq: ++seq, type: 'request', command, arguments: args });
	assert.notStrictEqual(response?.success, false, response?.message);
	return response?.body;
}
