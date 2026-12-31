import type {
	CodeAction,
	Command,
	CompletionItem,
	CompletionList,
	TextDocument,
	TextEdit,
} from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, afterEach, beforeEach, suite, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const folders: string[] = [];
const opened = new Set<string>();

const packages = {
	'node_modules/pk-lib/package.json': JSON.stringify({ name: 'pk-lib', version: '1.0.0', types: './index.d.ts' }),
	'node_modules/pk-lib/index.d.ts': [
		'export declare function pkFormat(date: Date): string;',
		'export declare class PkClass {}',
		'export interface PkInterface {}',
		'export declare namespace pkNamespace { const a: number }',
		`export { hidden as pkRenamed } from './inner.js';`,
		`export * from './inner.js';`,
		'declare const pkDefault: number;',
		'export default pkDefault;',
	].join('\n'),
	'node_modules/pk-lib/inner.d.ts': 'export declare const hidden: number;\nexport declare function pkStar(): void;\n',
	'node_modules/pk-lib/sub/package.json': JSON.stringify({ types: './index.d.ts' }),
	// one that no file of the project imports
	'node_modules/pk-other/package.json': JSON.stringify({ name: 'pk-other', version: '1.0.0', types: './index.d.ts' }),
	'node_modules/pk-other/index.d.ts': `export * from './inner.js';\nexport default function pkOther(): void;\n`,
	'node_modules/pk-other/inner.d.ts': 'export declare function pkOtherStar(): void;\n',
	'node_modules/pk-assign/package.json': JSON.stringify({ name: 'pk-assign', version: '1.0.0', types: './index.d.ts' }),
	'node_modules/pk-assign/index.d.ts':
		'export = pkAssign;\ndeclare function pkAssign(): void;\ndeclare namespace pkAssign { function pkMember(): void }\n',
	// one that the project does not list
	'node_modules/pk-unlisted/package.json': JSON.stringify({
		name: 'pk-unlisted',
		version: '1.0.0',
		types: './index.d.ts',
	}),
	'node_modules/pk-unlisted/index.d.ts': 'export declare function pkUnlisted(): void;\n',
};
const dependencies = { 'pk-lib': '*', 'pk-other': '*', 'pk-assign': '*' };

const ownFiles = {
	'src/lib/barrel.ts': 'export function pkBarrel() {}\n',
	'src/lib/index.ts': `export { pkBarrel } from './barrel';\nexport default class PkOwnDefault {}\n`,
	'src/again.ts': `export { pkBarrel as pkAgain } from './lib/barrel';\n`,
	'src/near.ts': 'export const pkNear = 1, near = 1;\n',
	'src/uses.ts': `import { pkFormat } from 'pk-lib';\nimport * as assign from 'pk-assign';\nvoid [pkFormat, assign];\n`,
	'src/Panel.vue':
		'<script lang="ts">\nexport const pkOfVue = 1;\n</script>\n<script setup lang="ts">\nconst inner = 1;\n</script>\n',
};

const names = [
	['pkFormat', 'pk-lib'],
	['PkClass', 'pk-lib'],
	['pkNamespace', 'pk-lib'],
	['pkRenamed', 'pk-lib'],
	['pkStar', 'pk-lib'],
	['pkDefault', 'pk-lib'],
	['pkOther', 'pk-other'],
	['pkOtherStar', 'pk-other'],
	['pkAssign', 'pk-assign'],
	['pkBarrel', './lib'],
	['PkOwnDefault', './lib'],
	['pkAgain', './again'],
	['pkNear', './near'],
	['pkOfVue', './Panel.vue'],
	['Panel', './Panel.vue'],
	['nextTick', 'vue'],
] as const;

const setup = (imports: string, name: string, attributes = ' lang="ts"') =>
	`<script setup${attributes}>\n${imports}const a = 1;\n¦${name}¦;\n</script>\n\n<template>{{ ¦${name}¦ }}</template>\n`;

/** What the file is for an import of `name`, whose places in the script and in the template are between two `¦` each. */
const projects: Record<string, {
	compilerOptions?: object;
	contentMappers?: object[];
	files?: Record<string, string>;
	settings?: object;
	/** The specifiers of the modules and names that have another one than in `names`. */
	specifiers?: Record<string, string>;
	getText?: (name: string) => string;
}> = {
	'without imports': {},
	'with the quotes that the file has': {
		settings: { quoteStyle: 'auto' },
		getText: name => setup('import { near } from "./near";\n', name),
	},
	'with an import of each kind': {
		getText: name =>
			setup(
				[
					`import type { PkInterface } from 'pk-lib';\n`,
					`import { near } from "./near";\n`,
					`import { pkOtherStar as star } from 'pk-other'\n`,
					`import * as uses from './uses';\n`,
				].join(''),
				name,
			),
	},
	'with an import of a module that the list has by another one': {
		getText: name => setup(`import { pkBarrel as barrel } from './lib/barrel';\n`, name),
		// TypeScript takes the module that the file imports already
		specifiers: { pkBarrel: './lib/barrel' },
	},
	'with both script blocks': {
		getText: name =>
			`<script lang="ts">\nimport { near } from './near';\nexport default { name: 'Both' };\n</script>\n\n${
				setup(`import { PkClass as Class } from 'pk-lib';\n`, name)
			}`,
	},
	'without setup, whose template is first': {
		getText: name =>
			`<template>{{ ¦${name}¦ }}</template>\n\n<script lang="ts">\nimport { near } from './near';\n¦${name}¦;\nexport default {};\n</script>\n`,
	},
	'with lines that end in CRLF': {
		getText: name => setup(`import { near } from './near';\n`, name).replaceAll('\n', '\r\n'),
	},
	'in JavaScript': { getText: name => setup('', name, '') },
	'with verbatimModuleSyntax': {
		compilerOptions: { verbatimModuleSyntax: true },
		getText: name => setup(`import type { PkInterface } from 'pk-lib';\n`, name),
	},
	'with isolatedModules': { compilerOptions: { isolatedModules: true } },
	'with a content mapper for a folder': {
		contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'], include: ['src/**/*'] }],
	},
	'with nodenext in an ES module package': {
		compilerOptions: { module: 'nodenext', moduleResolution: 'nodenext' },
		files: { 'package.json': JSON.stringify({ type: 'module', dependencies }) },
		specifiers: { './lib': './lib/index.js', './again': './again.js', './near': './near.js' },
	},
	'with nodenext in a CommonJS package': {
		compilerOptions: { module: 'nodenext', moduleResolution: 'nodenext' },
		files: { 'package.json': JSON.stringify({ type: 'commonjs', dependencies }) },
	},
	'with paths': {
		compilerOptions: { paths: { '@/*': ['./src/*'] } },
		settings: { importModuleSpecifier: 'non-relative' },
		specifiers: {
			'./lib': '@/lib',
			'./again': '@/again',
			'./near': '@/near',
			'./Panel.vue': '@/Panel.vue',
		},
		getText: name => setup(`import { near } from '@/near';\n`, name),
	},
	'with paths and the preference for relative ones': {
		compilerOptions: { paths: { '@/*': ['./src/*'] } },
		settings: { importModuleSpecifier: 'relative' },
	},
	'with rootDirs': {
		compilerOptions: { rootDirs: ['./src', './src/generated'] },
		files: { 'src/again.ts': 'export {};\n', 'src/generated/made.ts': 'export const pkAgain = 1;\n' },
		specifiers: { pkAgain: './made' },
	},
	'with components that have the names of a folder and a file': {
		files: { 'src/lib.vue': '<template></template>\n', 'src/near.vue': '<template></template>\n' },
	},
	'with the preference for index files': {
		settings: { importModuleSpecifierEnding: 'index' },
		specifiers: { './lib': './lib/index' },
	},
	'with the preference for .js endings': {
		settings: { importModuleSpecifierEnding: 'js' },
		specifiers: { './lib': './lib/index.js', './again': './again.js', './near': './near.js' },
	},
	'with .ts endings': {
		compilerOptions: { allowImportingTsExtensions: true, noEmit: true },
		specifiers: { './lib': './lib/index.ts', './again': './again.ts', './near': './near.ts' },
		getText: name => setup(`import { near } from './near.ts';\n`, name),
	},
	'with the preference for types at the end and double quotes': {
		settings: { quoteStyle: 'double', organizeImports: { typeOrder: 'last' } },
		getText: name => setup('import { hidden, type PkInterface } from "pk-lib";\n', name),
	},
};

suite('imports into a template', () => {
	// the servers are those of all specs
	beforeEach(() => setPreferences({ quoteStyle: 'single' }));
	after(() => setPreferences({}));
	afterEach(async () => {
		const server = await getLanguageServer();
		for (const uri of opened) {
			await server.close(uri);
		}
		opened.clear();
		for (const folder of folders.splice(0)) {
			fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
		}
	});

	test('the names of packages are imported into a file without script', async () => {
		const project = createProject({ ...packages, ...ownFiles });
		const text = '<template>{{ pkFormat }}</template>\n';
		const document = await project.open('src/App.vue', text);
		assert.strictEqual(
			await acceptInTemplate(document, text.indexOf(' }}'), 'pkFormat', 'pk-lib'),
			`<script setup lang="ts">\nimport { pkFormat } from 'pk-lib';\n</script>\n\n${text}`,
		);
		assert.deepStrictEqual(await fixInTemplate(document, text.indexOf('pkFormat')), {
			'Add import from "pk-lib"': `<script setup lang="ts">\nimport { pkFormat } from 'pk-lib';\n</script>\n\n${text}`,
		});
	});

	suite('an import that is accepted in the template is the one that a script gets', () => {
		for (
			const [title, { compilerOptions, contentMappers, files, settings, specifiers, getText }] of Object.entries(
				projects,
			)
		) {
			test(title, async () => {
				const project = createProject({ ...packages, ...ownFiles, ...files }, { compilerOptions, contentMappers });
				if (settings) {
					await setPreferences({ quoteStyle: 'single', ...settings });
				}
				const results: string[] = [];
				const expected: string[] = [];
				for (const [name, specifier] of names) {
					const marked = getText?.(name) ?? setup('', name);
					const { text, script, template } = getPlaces(marked, name);
					const document = await project.open('src/App.vue', text);
					const source = specifiers?.[name] ?? specifiers?.[specifier] ?? specifier;
					expected.push(`${name} ${source}\n${await acceptInScript(document, script, name, source)}`);
					results.push(`${name} ${source}\n${await acceptInTemplate(document, template, name, source)}`);
				}
				assert.deepStrictEqual(results, expected);
			});
		}
	});

	test('the template lists what a script can import, and no name twice', async () => {
		const project = createProject({
			...packages,
			...ownFiles,
			'src/values.ts':
				'export const pkProp = 1, pkBinding = 1, pkItem = 1, pkSlot = 1, pkInScript = 1, pkFree = 1, $attrs = 1;\n',
		});
		const { text, places } = getMarked(
			`<script lang="ts">\nimport { pkInScript } from './values';\n</script>\n`
				+ `<script setup lang="ts">\ndefineProps<{ pkProp: string }>();\nconst pkBinding = 1;\n</script>\n`
				+ `<template><p v-for="pkItem of 3"><Panel v-slot="{ pkSlot }">{{ p¦ }}</Panel></p>{{ $¦ }}</template>\n`,
		);
		const document = await project.open('src/App.vue', text);
		const getSources = async (place: number, pattern: RegExp) => {
			const server = await getLanguageServer();
			const position = document.positionAt(place);
			const lists = [
				await completeInTemplate(document, place),
				(await server.typescript<CompletionList>('textDocument/completion', {
					textDocument: { uri: document.uri },
					position,
				})).items,
			];
			return lists.flat()
				.filter(item => pattern.test(item.label))
				.map(item => `${item.label} ${item.labelDetails?.description ?? ''}`.trim())
				.sort();
		};
		assert.deepStrictEqual(await getSources(places[0]!, /^pk/), [
			'pkAgain ./again',
			'pkAssign pk-assign',
			'pkBarrel ./lib',
			'pkBinding',
			'pkDefault pk-lib',
			'pkFormat pk-lib',
			'pkFree ./values',
			'pkInScript',
			'pkItem',
			'pkMember pk-assign',
			'pkNamespace pk-lib',
			'pkNear ./near',
			'pkOfVue ./Panel.vue',
			'pkOther pk-other',
			'pkOtherStar pk-other',
			'pkProp',
			'pkRenamed pk-lib',
			'pkSlot',
			'pkStar pk-lib',
		]);
		assert.deepStrictEqual(await getSources(places[1]!, /^\$attrs/), ['$attrs']);
	});

	test('a file whose script is another file has nothing to import', async () => {
		const project = createProject({ ...packages, ...ownFiles });
		const { text, places } = getMarked('<script lang="ts" src="./near.ts"></script>\n<template>{{ pk¦ }}</template>\n');
		const document = await project.open('src/App.vue', text);
		const items = await completeInTemplate(document, places[0]!);
		assert.deepStrictEqual(items.filter(item => item.labelDetails?.description).map(item => item.label), []);
		assert.deepStrictEqual(await fixInTemplate(document, places[0]!), {});
	});

	test('the names in scope are before those to import', async () => {
		const project = createProject({ ...packages, ...ownFiles });
		const { text, places } = getMarked(
			'<script setup lang="ts">\nconst pkZ = 1;\n</script>\n<template>{{ p¦ }}</template>\n',
		);
		const items = await completeInTemplate(await project.open('src/App.vue', text), places[0]!);
		const getSortText = (label: string) => items.find(item => item.label === label)?.sortText ?? label;
		assert.ok(getSortText('pkZ') < getSortText('pkFormat'));
	});

	test('the quick fix imports a name from each module that a script offers', async () => {
		const project = createProject(
			{
				...packages,
				...ownFiles,
				// a package of the workspace: its files are no files of the project
				'packages/ui/package.json': JSON.stringify({ name: 'pk-ui', types: './src/index.ts' }),
				'packages/ui/src/index.ts': `export { pkButton, pkUsed } from './button';\n`,
				'packages/ui/src/button.ts': 'export const pkButton = 1, pkUsed = 1;\n',
				'package.json': JSON.stringify({ dependencies: { ...dependencies, 'pk-ui': 'workspace:*' } }),
			},
			{ links: { 'node_modules/pk-ui': 'packages/ui' } },
		);
		for (
			const name of ['pkFormat', 'pkRenamed', 'pkDefault', 'pkOtherStar', 'pkAssign', 'pkBarrel', 'pkAgain', 'pkButton']
		) {
			const { text, script, template } = getPlaces(setup('', name), name);
			const document = await project.open('src/App.vue', text);
			const expected = await fixInScript(document, script - name.length, name);
			assert.notDeepStrictEqual(expected, {}, name);
			assert.deepStrictEqual(await fixInTemplate(document, template - name.length), expected, name);
		}

		// with the package in the program, a script offers its file too
		await project.write('src/usesUi.ts', `import { pkUsed } from 'pk-ui';\nvoid pkUsed;\n`);
		const { text, script, template } = getPlaces(setup('', 'pkButton'), 'pkButton');
		const document = await project.open('src/App.vue', text);
		const title = 'Add import from "pk-ui"';
		const { [title]: expected } = await fixInScript(document, script - 'pkButton'.length, 'pkButton');
		assert.ok(expected);
		assert.deepStrictEqual(await fixInTemplate(document, template - 'pkButton'.length), { [title]: expected });
	});

	test('a name that a module exports again under another name is imported by that name', async () => {
		const project = createProject({ ...packages, ...ownFiles });
		const text = '<script setup lang="ts">\nconst a = 1;\n</script>\n\n<template>{{ pkAgain }}</template>\n';
		const document = await project.open('src/App.vue', text);
		const imported = text.replace('const a', `import { pkAgain } from './again';\n\nconst a`);
		assert.strictEqual(await acceptInTemplate(document, text.indexOf(' }}'), 'pkAgain', './again'), imported);
		assert.deepStrictEqual(await fixInTemplate(document, text.indexOf('pkAgain')), {
			'Add import from "./again"': imported,
		});
	});

	test('an import is that for the text at the time when it is accepted', async () => {
		const { vueserver, editDuring } = await getLanguageServer();
		const project = createProject({ ...packages, ...ownFiles });
		const { text, script } = getPlaces(setup('', 'pkFormat'), 'pkFormat');
		const document = await project.open('src/App.vue', text);
		const item = findItem(await completeInTemplate(document, text.indexOf(' }}')), 'pkFormat', 'pk-lib')!;
		for (
			const [title, edited] of [
				['typed on in the template', text.replace(' }}', ' + a }} <p>{{ a }}</p>')],
				['a line above', text.replace('const a', '// a line\nconst a')],
				['an import from the package', text.replace('const a', `import { PkClass } from 'pk-lib';\nconst a`)],
			] as const
		) {
			const editedDocument = await project.open('src/App.vue', edited);
			const expected = await acceptInScript(
				editedDocument,
				script + edited.indexOf('const a') - text.indexOf('const a'),
				'pkFormat',
				'pk-lib',
			);
			assert.strictEqual(
				applyImport(editedDocument, await vueserver.sendCompletionResolveRequest(item)),
				expected,
				title,
			);

			// the edit comes behind the question
			await project.open('src/App.vue', text);
			const { additionalTextEdits } = await editDuring(
				document.uri,
				edited,
				() => vueserver.sendCompletionResolveRequest(item),
			);
			assert.ok(
				!additionalTextEdits
					|| applyEdits(document, additionalTextEdits)
						=== text.replace('const a', `import { pkFormat } from 'pk-lib';\n\nconst a`)
					|| applyEdits(editedDocument, additionalTextEdits) === expected,
				title,
			);
		}

		// imported by hand
		for (
			const imported of [
				text.replace('const a', `import { pkFormat } from 'pk-lib';\nconst a`),
				`<script>\nimport { pkFormat } from 'pk-lib';\nexport default {};\n</script>\n<template>{{ pkFormat }}</template>\n`,
			]
		) {
			await project.open('src/App.vue', imported);
			assert.strictEqual((await vueserver.sendCompletionResolveRequest(item)).additionalTextEdits, undefined);
		}
	});

	test('what can be imported follows the other files and package.json', async () => {
		const project = createProject({ ...packages, ...ownFiles });
		const { text, places } = getMarked('<template>{{ pk¦ }}</template>\n');
		const document = await project.open('src/App.vue', text);
		const getNames = async () =>
			(await completeInTemplate(document, places[0]!)).map(item => item.label).filter(label =>
				/^pk(Near|New|Unlisted)$/.test(label)
			).sort();
		assert.deepStrictEqual(await getNames(), ['pkNear']);
		await project.write('src/new.ts', 'export const pkNew = 1;\n');
		assert.deepStrictEqual(await getNames(), ['pkNear', 'pkNew']);
		await project.write('package.json', JSON.stringify({ dependencies: { ...dependencies, 'pk-unlisted': '*' } }));
		assert.deepStrictEqual(await getNames(), ['pkNear', 'pkNew', 'pkUnlisted']);
	});
});

/** `preferences` and otherwise the defaults. */
async function setPreferences(preferences: object) {
	const server = await getLanguageServer();
	await server.changeConfiguration({ javascript: { preferences }, typescript: { preferences } });
}

function createProject(
	files: Record<string, string>,
	{ compilerOptions, contentMappers, links = {} }: {
		compilerOptions?: object;
		contentMappers?: object[];
		links?: Record<string, string>;
	} = {},
) {
	const folder = fs.mkdtempSync(path.join(testWorkspacePath, 'package-imports-'));
	folders.push(folder);
	const write = (file: string, text: string) => {
		const filePath = path.join(folder, file);
		fs.mkdirSync(path.dirname(filePath), { recursive: true });
		fs.writeFileSync(filePath, text);
		// as an editor writes it, which is how TypeScript looks for a package.json in the changes
		return URI.file(filePath).toString();
	};
	const all = {
		'package.json': JSON.stringify({ dependencies }),
		'tsconfig.json': JSON.stringify({
			compilerOptions: {
				strict: true,
				target: 'esnext',
				module: 'esnext',
				moduleResolution: 'bundler',
				allowJs: true,
				types: [],
				...compilerOptions,
			},
			include: ['src'],
			contentMappers: contentMappers ?? [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
		}),
		...files,
	};
	for (const [file, text] of Object.entries(all)) {
		write(file, text);
	}
	for (const [link, target] of Object.entries(links)) {
		fs.symlinkSync(path.join(folder, target), path.join(folder, link), 'junction');
	}
	return {
		async open(file: string, text: string) {
			const uri = write(file, text);
			opened.add(uri);
			return await (await getLanguageServer()).open(uri, 'vue', text);
		},
		/** Writes a file, which the file watcher of the editor reports to both servers. */
		async write(file: string, text: string) {
			const type = fs.existsSync(path.join(folder, file)) ? 2 : 1;
			const changes = [{ uri: write(file, text), type: type as 1 | 2 }];
			const server = await getLanguageServer();
			await server.changeWatchedFiles(changes);
			await server.vueserver.connection.sendNotification('workspace/didChangeWatchedFiles', { changes });
		},
	};
}

/** `text` without its `¦`, and where they stood. */
function getMarked(text: string) {
	const places: number[] = [];
	const parts = text.split('¦');
	for (const part of parts.slice(0, -1)) {
		places.push((places.at(-1) ?? 0) + part.length);
	}
	return { text: parts.join(''), places };
}

/** The ends of `name` in the script and in the template of `text`, between two `¦` each. */
function getPlaces(marked: string, name: string) {
	const { text, places } = getMarked(marked);
	const ends = [places[1]!, places[3]!];
	assert.ok(ends.every(end => text.slice(end - name.length, end) === name));
	const [script, template] = text.slice(ends[0]).startsWith(';') ? ends : [ends[1]!, ends[0]!];
	return { text, script: script!, template: template! };
}

async function completeInTemplate(document: TextDocument, offset: number): Promise<CompletionItem[]> {
	const { vueserver } = await getLanguageServer();
	let list = await vueserver.sendCompletionRequest(document.uri, document.positionAt(offset));
	// on a slow machine, TypeScript may still read the packages
	for (let i = 0; list?.isIncomplete && i < 100; i++) {
		await new Promise(resolve => setTimeout(resolve, 100));
		list = await vueserver.sendCompletionRequest(document.uri, document.positionAt(offset));
	}
	return list?.items ?? [];
}

async function acceptInTemplate(document: TextDocument, offset: number, name: string, source: string) {
	const { vueserver } = await getLanguageServer();
	const item = findItem(await completeInTemplate(document, offset), name, source);
	return item && applyImport(document, await vueserver.sendCompletionResolveRequest(item));
}

async function acceptInScript(document: TextDocument, offset: number, name: string, source: string) {
	const { typescript } = await getLanguageServer();
	const list = await typescript<CompletionList>('textDocument/completion', {
		textDocument: { uri: document.uri },
		position: document.positionAt(offset),
	});
	const item = findItem(list.items, name, source);
	assert.ok(
		item,
		`a script offers ${name} from ${source}: ${
			list.items.filter(item => item.label === name).map(item => item.labelDetails?.description)
		}`,
	);
	return applyImport(document, item);
}

function findItem(items: CompletionItem[], name: string, source: string) {
	return items.find(item => item.label === name && item.labelDetails?.description === source);
}

function applyImport(document: TextDocument, item: CompletionItem) {
	assert.ok(item.additionalTextEdits?.length, `an import of ${item.label}`);
	return applyEdits(document, item.additionalTextEdits);
}

/** The text of the file after each quick fix that adds an import for the name at `offset` of the template. */
async function fixInTemplate(document: TextDocument, offset: number) {
	const { vueserver } = await getLanguageServer();
	const position = document.positionAt(offset);
	return toFixes(
		document,
		await vueserver.sendCodeActionsRequest(document.uri, { start: position, end: position }, {
			diagnostics: [],
			only: ['quickfix'],
			triggerKind: 1,
		}),
	);
}

async function fixInScript(document: TextDocument, offset: number, name: string) {
	const { typescript } = await getLanguageServer();
	const { items } = await typescript('textDocument/diagnostic', { textDocument: { uri: document.uri } });
	const range = { start: document.positionAt(offset), end: document.positionAt(offset + name.length) };
	return toFixes(
		document,
		await typescript('textDocument/codeAction', {
			textDocument: { uri: document.uri },
			range,
			context: {
				diagnostics: items.filter((item: any) => item.code === 2304 && document.offsetAt(item.range.start) === offset),
				only: ['quickfix'],
			},
		}),
	);
}

function toFixes(document: TextDocument, actions: (CodeAction | Command)[] | null | undefined) {
	return Object.fromEntries(
		(actions ?? [])
			.filter((action): action is CodeAction => action.title.startsWith('Add import from '))
			.map(action => [action.title, applyEdits(document, Object.values(action.edit!.changes!)[0]!)]),
	);
}

function applyEdits(document: TextDocument, edits: readonly TextEdit[]) {
	let text = document.getText();
	// of two edits at one place the first is before the second
	const sorted = edits.map((edit, i) => ({ edit, i })).sort((a, b) =>
		document.offsetAt(b.edit.range.start) - document.offsetAt(a.edit.range.start) || b.i - a.i
	);
	for (const { edit } of sorted) {
		text = text.slice(0, document.offsetAt(edit.range.start)) + edit.newText
			+ text.slice(document.offsetAt(edit.range.end));
	}
	return text;
}
