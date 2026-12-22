import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, test } from 'node:test';

const languageServerDir = path.resolve(import.meta.dirname, '../../../packages/language-server');
const require = createRequire(import.meta.url);
const { launchServer }: typeof import('@typescript/server-harness') = createRequire(`${languageServerDir}/`)(
	'@typescript/server-harness',
);

const component = `<script setup lang="ts">
import Other from './Other.vue';
</script>
`;
const files: Record<string, string> = {
	'tsconfig.json': JSON.stringify({
		compilerOptions: {
			module: 'esnext',
			moduleResolution: 'bundler',
			rewriteRelativeImportExtensions: true,
			types: [],
		},
		include: ['src'],
	}),
	'package.json': JSON.stringify({ type: 'module', imports: { '#components/*': './src/*' } }),
	'src/Other.vue': '<template><div /></template>\n',
	'src/Unused.vue': component,
	'src/folder/index.ts': 'export const inFolder = 1;\n',
	'src/value.ts': 'export const value = 1;\n',
	'src/main.ts': `import Other from './Other.vue';
import { inFolder } from './folder';

console.log(Other, inFolder, value);
`,
	'src/pages/page.ts': 'console.log(OtherVue);\n',
	// more than the 20 MB of files other than TypeScript that a project may have
	'src/Large.vue': `<!--${'-'.repeat(21 * 1024 * 1024)}-->\n`,
};

let workspace: string;
let server: import('@typescript/server-harness').Server;
let seq = 0;

// the tsserver of the TypeScript that VS Code has, started as this extension makes VS Code start it
before(async () => {
	workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-patch-tsserver-')));
	for (const [file, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(workspace, file)), { recursive: true });
		fs.writeFileSync(path.join(workspace, file), content);
	}
	server = launchServer(
		require.resolve('typescript-6/lib/tsserver.js'),
		[
			'--disableAutomaticTypingAcquisition',
			'--suppressDiagnosticEvents',
			'--globalPlugins',
			'@vue/typescript-plugin',
			'--pluginProbeLocations',
			languageServerDir,
		],
		['--require', path.resolve(import.meta.dirname, '../out/patch-tsserver.js')],
	);
	await request('configure', { preferences: { importModuleSpecifierPreference: 'shortest' } });
	await request('updateOpen', {
		openFiles: ['src/main.ts', 'src/pages/page.ts'].map(file => ({
			file: resolve(file),
			fileContent: files[file],
		})),
	});
});

after(async () => {
	await server.kill();
	fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5 });
});

test('a project has the .vue files of its folder, however large they are together', async () => {
	const { fileNames, languageServiceDisabled } = await request('projectInfo', {
		file: resolve('src/main.ts'),
		needFileNameList: true,
	});
	assert.ok(fileNames.some((file: string) => file.endsWith('/src/Unused.vue')));
	assert.strictEqual(languageServiceDisabled, false);
});

test('an import keeps its form when what it names is renamed in a file that imports a .vue file', async () => {
	const edits = await request('getEditsForFileRename', {
		file: resolve('src/main.ts'),
		oldFilePath: resolve('src/folder'),
		newFilePath: resolve('src/renamed'),
	});
	assert.deepStrictEqual(newTexts(edits), ['./renamed']);
});

test('an import is added without an extension to a file that imports a .vue file', async () => {
	assert.deepStrictEqual(await getImportFixes('src/main.ts', 'value'), ['Add import from "./value"']);
});

test('a component is imported by a subpath of the package with the name of its file', async () => {
	assert.deepStrictEqual(await getImportFixes('src/pages/page.ts', 'OtherVue', 'non-relative'), [
		'Add import from "#components/Other.vue"',
	]);
});

test('an import of a .vue file is not one to rewrite for its output', async () => {
	const diagnostics = await request('semanticDiagnosticsSync', { file: resolve('src/main.ts') });
	// `value` has no import
	assert.deepStrictEqual(diagnostics.map((diagnostic: any) => diagnostic.code), [2304]);
});

async function getImportFixes(file: string, name: string, importModuleSpecifierPreference = 'shortest') {
	await request('configure', { preferences: { importModuleSpecifierPreference } });
	const lines = files[file]!.slice(0, files[file]!.lastIndexOf(name)).split('\n');
	const position = { line: lines.length, offset: lines.at(-1)!.length + 1 };
	const fixes = await request('getCodeFixes', {
		file: resolve(file),
		startLine: position.line,
		startOffset: position.offset,
		endLine: position.line,
		endOffset: position.offset + name.length,
		errorCodes: [2304],
	});
	return fixes.map((fix: any) => fix.description);
}

function newTexts(edits: any[]) {
	return edits.flatMap(({ textChanges }) => textChanges.map((change: any) => change.newText));
}

function resolve(file: string) {
	return path.join(workspace, file).replaceAll('\\', '/');
}

async function request(command: string, args: unknown): Promise<any> {
	const response = await server.message({ seq: ++seq, type: 'request', command, arguments: args });
	assert.notStrictEqual(response?.success, false, response?.message);
	return response?.body;
}
