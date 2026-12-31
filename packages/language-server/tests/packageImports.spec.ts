import type {
	CodeAction,
	Command,
	CompletionItem,
	CompletionList,
	TextDocument,
	TextEdit,
} from '@volar/language-server';
import { DocumentDropRequest } from '@volar/language-server/protocol.js';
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

/** Each kind of thing that a package can export under a name that a tag can have. */
const componentPackages = {
	'node_modules/pk-ui/package.json': JSON.stringify({ name: 'pk-ui', version: '1.0.0', types: './index.d.ts' }),
	'node_modules/pk-ui/index.d.ts': [
		`import type { Component, DefineComponent, FunctionalComponent, VNode } from 'vue';`,
		'export declare const PkButton: DefineComponent<{ kind?: string }>;',
		'export declare const PkIcon: FunctionalComponent<{ name: string }>;',
		'export declare const PkTable: <T>(props: { rows: T[] }) => VNode & { __ctx?: { props: { rows: T[] } } };',
		'export declare function PkFunction(props: { a: number }): VNode;',
		'export declare const PkOptions: { setup(): void };',
		'export declare const PkComponent: Component;',
		'export declare const PkUntyped: any;',
		'export declare class PkStore { x: number }',
		'export declare const PkVersion: string;',
		'export declare const PK_KEY: unique symbol;',
		'export declare enum PkSize { Small }',
		'export declare const PkTheme: { color: string };',
		'export declare const PkStory: { render?: () => void; args: object };',
		'export declare const PkAction: () => void;',
		'export declare function PkRegister(app: object): void;',
		'export declare const pkLowercase: DefineComponent;',
		'export declare function pkUse(): void;',
	].join('\n'),
	// as `vuedraggable`, whose component is its default export, with a name that no tag can have
	'node_modules/pk-drag/package.json': JSON.stringify({ name: 'pk-drag', version: '1.0.0', types: './index.d.ts' }),
	'node_modules/pk-drag/index.d.ts': [
		`import type { DefineComponent } from 'vue';`,
		'declare const pkDraggable: DefineComponent<{ list: unknown[] }>;',
		'export declare function pkSort(): void;',
		'export default pkDraggable;',
	].join('\n'),
	// as `vue-multiselect`: Vue 3 has no such class, and the component is exported twice
	'node_modules/pk-select/package.json': JSON.stringify({ name: 'pk-select', version: '1.0.0', types: './index.d.ts' }),
	'node_modules/pk-select/index.d.ts': [
		`import Vue from 'vue';`,
		'declare class PkSelect extends Vue {}',
		'export default PkSelect;',
		'export { PkSelect };',
	].join('\n'),
	'package.json': JSON.stringify({ dependencies: { 'pk-ui': '*', 'pk-drag': '*', 'pk-select': '*' } }),
};

const componentFiles = {
	'src/PkCard.vue': '<template><p /></template>\n',
	'src/pk-kebab.vue': '<template><p /></template>\n',
	'src/PkFolder/index.vue': '<template><p /></template>\n',
	'src/PkGeneric.vue': '<script setup lang="ts" generic="T">\ndefineProps<{ item: T }>();\n</script>\n',
	'src/barrel.ts': `export { default as PkAlias } from './PkCard.vue';\n`,
	// a component that is listed once, from the shorter path
	'src/parts/index.ts': `export { default as PkPart } from './PkPart.vue';\n`,
	'src/parts/PkPart.vue': '<template><p /></template>\n',
};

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

	suite('at a tag', () => {
		const script = '<script setup lang="ts">\nconst a = 1;\n</script>\n\n';
		const tag = (name: string, start = script) => getMarked(`${start}<template><${name}¦ /></template>\n`);
		const getKebab = (name: string) => name.replace(/\B[A-Z]/g, '-$&').toLowerCase();
		/** The name, where it comes from as the list shows it and as the quick fix names it, and the import. */
		const components = [
			['PkCard', 'src/PkCard.vue', './PkCard.vue', `import PkCard from './PkCard.vue';`],
			['PkKebab', 'src/pk-kebab.vue', './pk-kebab.vue', `import PkKebab from './pk-kebab.vue';`],
			['PkFolder', 'src/PkFolder/index.vue', './PkFolder/index.vue', `import PkFolder from './PkFolder/index.vue';`],
			['PkGeneric', 'src/PkGeneric.vue', './PkGeneric.vue', `import PkGeneric from './PkGeneric.vue';`],
			['PkPart', 'src/parts/PkPart.vue', './parts', `import { PkPart } from './parts';`],
			['PkAlias', './barrel', './barrel', `import { PkAlias } from './barrel';`],
			['PkButton', 'pk-ui', 'pk-ui', `import { PkButton } from 'pk-ui';`],
			['PkDraggable', 'pk-drag', 'pk-drag', `import PkDraggable from 'pk-drag';`],
			['PkSelect', 'pk-select', 'pk-select', `import { PkSelect } from 'pk-select';`],
		] as const;

		for (const isLoaded of [false, true]) {
			test(`a component is imported by its name${isLoaded ? ', from packages that the project has loaded' : ''}`, async () => {
				const project = createProject({
					...componentPackages,
					...componentFiles,
					...isLoaded && { 'src/uses.ts': `import 'pk-ui';\nimport 'pk-drag';\nimport 'pk-select';\n` },
				});
				for (const [name, source, specifier, statement] of components) {
					for (const written of [name, getKebab(name)]) {
						const { text, places: [end] } = tag(written);
						const expected = text.replace('const a', `${statement}\n\nconst a`);
						const document = await project.open('src/App.vue', text);
						assert.strictEqual(await acceptInTemplate(document, end!, name, source), expected);
						assert.deepStrictEqual(
							await fixInTemplate(document, end!),
							{ [`Add import from "${specifier}"`]: expected },
							written,
						);
					}
				}
			});
		}

		test('a component is imported, also by a drop, whose file was made after the list', async () => {
			const project = createProject({ ...componentPackages, ...componentFiles });
			const { text, places } = tag('PkMade');
			let document = await project.open('src/App.vue', text);
			assert.ok(!(await completeInTemplate(document, places[0]!)).some(({ label }) => label === 'PkMade'));
			// as in an editor: the file is there, is opened, and gets an import and what it exports
			await project.write('src/PkMade.vue', '');
			await project.open('src/PkMade.vue', '');
			await project.open(
				'src/PkMade.vue',
				`<script setup lang="ts">\nimport { ref } from 'vue';\nconst a = ref(1);\n</script>\n<template>{{ a }}</template>\n`,
			);
			document = await project.open('src/App.vue', text);
			const expected = text.replace('const a', `import PkMade from './PkMade.vue';\n\nconst a`);
			assert.strictEqual(await acceptInTemplate(document, places[0]!, 'PkMade', 'src/PkMade.vue'), expected);
			assert.deepStrictEqual(await fixInTemplate(document, places[0]!), { 'Add import from "./PkMade.vue"': expected });
			const { vueserver } = await getLanguageServer();
			const { text: other, places: [place] } = tag('div');
			document = await project.open('src/App.vue', other);
			const drop = await vueserver.connection.sendRequest(DocumentDropRequest.type, {
				textDocument: { uri: document.uri },
				position: document.positionAt(place!),
				dataTransfer: [{ mimeType: 'text/uri-list', value: document.uri.replace('App.vue', 'PkMade.vue') }],
			});
			assert.strictEqual(
				applyEdits(document, drop?.additionalEdit?.changes?.[document.uri] ?? []),
				other.replace('const a', `import PkMade from './PkMade.vue';\n\nconst a`),
			);
		});

		test('the import goes into the script that the file has', async () => {
			const project = createProject({ ...componentPackages, ...componentFiles });
			for (
				const [start, expected] of [
					['', `<script setup lang="ts">\nimport { PkButton } from 'pk-ui';\n</script>\n\n`],
					[
						'<script setup>\nconst a = 1;\n</script>\n',
						`<script setup>\nimport { PkButton } from 'pk-ui';\n\nconst a = 1;\n</script>\n`,
					],
					[
						`<script setup lang="ts">\nimport { PkIcon } from 'pk-ui';\n</script>\n`,
						`<script setup lang="ts">\nimport { PkButton, PkIcon } from 'pk-ui';\n</script>\n`,
					],
				] as const
			) {
				const { text, places } = tag('PkButton', start);
				const document = await project.open('src/App.vue', text);
				const result = expected + text.slice(start.length);
				assert.strictEqual(await acceptInTemplate(document, places[0]!, 'PkButton', 'pk-ui'), result);
				assert.deepStrictEqual(await fixInTemplate(document, places[0]!), { 'Add import from "pk-ui"': result });
			}
			const { text, places } = tag('PkButton', '<script lang="ts" src="./script.ts"></script>\n');
			const document = await project.open('src/App.vue', text);
			assert.strictEqual(await acceptInTemplate(document, places[0]!, 'PkButton', 'pk-ui'), undefined);
			assert.deepStrictEqual(await fixInTemplate(document, places[0]!), {});
		});

		test('a component without `<script setup>` gets the component as an option', async () => {
			const project = createProject({ ...componentPackages, ...componentFiles });
			const statement = `import { PkButton } from 'pk-ui';\n`;
			for (
				const [script, expected] of [
					['export default {};\n', `${statement}\nexport default { components: { PkButton } };\n`],
					[
						`import { defineComponent } from 'vue';\n\nexport default defineComponent({\n\tname: 'App',\n});\n`,
						`${statement}import { defineComponent } from 'vue';\n\nexport default defineComponent({\n\tname: 'App',\n\tcomponents: { PkButton },\n});\n`,
					],
					[
						`import { PkIcon } from 'pk-ui';\n\nexport default {\n\tcomponents: { PkIcon },\n};\n`,
						`import { PkButton, PkIcon } from 'pk-ui';\n\nexport default {\n\tcomponents: { PkIcon, PkButton },\n};\n`,
					],
					// an option whose value is written elsewhere stays as it is
					[
						'const components = {};\nexport default { components };\n',
						`${statement}\nconst components = {};\nexport default { components };\n`,
					],
				] as const
			) {
				for (const name of ['PkButton', 'pk-button']) {
					const { text, places } = tag(name, `<script lang="ts">\n${script}</script>\n`);
					const document = await project.open('src/App.vue', text);
					const result = text.replace(script, expected);
					assert.deepStrictEqual(await fixInTemplate(document, places[0]!), { 'Add import from "pk-ui"': result });
					if (name === 'PkButton') {
						assert.strictEqual(await acceptInTemplate(document, places[0]!, 'PkButton', 'pk-ui'), result);
					}
				}
			}
			// with `<script setup>`, the import is enough
			const start =
				'<script lang="ts">\nexport default {};\n</script>\n<script setup lang="ts">\nconst a = 1;\n</script>\n';
			const { text, places } = tag('PkButton', start);
			const document = await project.open('src/App.vue', text);
			const result = text.replace('const a', `${statement}\nconst a`);
			assert.strictEqual(await acceptInTemplate(document, places[0]!, 'PkButton', 'pk-ui'), result);
			assert.deepStrictEqual(await fixInTemplate(document, places[0]!), { 'Add import from "pk-ui"': result });
		});

		test('what TypeScript knows to be no component is not listed', async () => {
			const project = createProject({
				...componentPackages,
				...componentFiles,
				'src/uses.ts': `import 'pk-ui';\nimport 'pk-drag';\nimport 'pk-select';\n`,
				'src/own.ts': [
					`import { defineComponent, h } from 'vue';`,
					`export const PkDefined = defineComponent({});`,
					`export const PkPlain = () => h('p');`,
					`export class PkError extends Error {}`,
					`export const PK_LIMIT = 1;`,
				].join('\n'),
			});
			const { text, places } = tag('Pk');
			const items = await completeInTemplate(await project.open('src/App.vue', text), places[0]!);
			assert.deepStrictEqual(
				items.map(item => item.label).filter(label => /^pk/i.test(label)).sort(),
				[
					...components.map(([name]) => name),
					'PkComponent',
					'PkDefined',
					'PkFunction',
					'PkIcon',
					'PkOptions',
					'PkPlain',
					'PkTable',
					'PkUntyped',
				].sort(),
			);
		});

		test('a component that the file has is no component to import', async () => {
			const own = [
				[`import PkGeneric from './PkGeneric.vue';`, ['PkGeneric']],
				[`import { PkRenamed as PkOwn } from './generics';`, ['PkOwn']],
				[`import { PkTable, PkIcon } from 'pk-ui';`, ['PkIcon', 'PkTable']],
				[`import { PkRenamed } from './generics';\nconst PkConst = PkRenamed;`, ['PkConst', 'PkRenamed']],
				[
					`import { defineComponent, h } from 'vue';\nconst PkSetup = defineComponent(<T,>(props: { a: T }) => () => h('p'));`,
					['PkSetup'],
				],
				[
					`import { type FunctionalComponent, h } from 'vue';\nconst PkTyped: FunctionalComponent<{ a: string }> = () => h('p');`,
					['PkTyped'],
				],
				// the type of a function does not tell that it is a component
				[
					`import { h } from 'vue';\nconst PkPlain = () => h('p');\nconst PkNamed = Object.assign(() => h('p'), { displayName: 'a' });\nconst PkAny = (): any => 1;`,
					[],
				],
			] as const;
			const project = createProject({
				...componentPackages,
				...componentFiles,
				'src/generics.ts': `export { default as PkRenamed } from './PkGeneric.vue';\n`,
			});
			for (const lang of ['ts', 'js']) {
				for (const [script, names] of own) {
					if (lang === 'js' && /: |<T/.test(script)) {
						continue;
					}
					const { text, places } = tag('Pk', `<script setup lang="${lang}">\n${script}\n</script>\n\n`);
					const items = await completeInTemplate(await project.open('src/App.vue', text), places[0]!);
					const isOwn = (item: CompletionItem) => !item.labelDetails?.description;
					assert.deepStrictEqual(
						items.filter(item => /^Pk/.test(item.label) && isOwn(item)).map(item => item.label).sort(),
						names,
						script,
					);
					assert.deepStrictEqual(
						items.filter(item => names.some(name => name === item.label) && !isOwn(item)),
						[],
						script,
					);
				}
			}
		});

		test('a component with a lowercase name is imported for the tag that is written', async () => {
			const project = createProject({
				'src/own.ts': [
					`import { defineComponent, h, type FunctionalComponent } from 'vue';`,
					`export const pkList = defineComponent({});`,
					`export const pkIcon: FunctionalComponent = () => h('p');`,
					`export const pkNamed = Object.assign(() => h('p'), { displayName: 'a' });`,
					`export const pkOther = 1;`,
				].join('\n'),
			});
			for (
				const [name, expected] of [
					['pk-list', { 'Add import from "./own"': `import { pkList } from './own';` }],
					['pk-icon', { 'Add import from "./own"': `import { pkIcon } from './own';` }],
					['pk-named', {}],
					['PkList', {}],
					['pk-other', {}],
				] as const
			) {
				const { text, places } = tag(name);
				const fixes = await fixInTemplate(await project.open('src/App.vue', text), places[0]!);
				assert.deepStrictEqual(
					fixes,
					Object.fromEntries(
						Object.entries(expected).map((
							[title, statement],
						) => [title, text.replace('const a', `${statement}\n\nconst a`)]),
					),
				);
			}
		});

		test('a component of Vue is listed once', async () => {
			const project = createProject(componentPackages);
			const { text, places } = tag('Tele');
			const items = await completeInTemplate(await project.open('src/App.vue', text), places[0]!);
			assert.strictEqual(items.filter(item => item.label === 'Teleport').length, 1);
		});

		test('before the first letter the Vue files are listed, and are imported as from the list with all', async () => {
			const project = createProject({ ...componentPackages, ...componentFiles });
			const { vueserver } = await getLanguageServer();
			const files = ['PkCard', 'PkFolder', 'PkGeneric', 'PkKebab', 'PkPart'];
			const { text, places } = tag('');
			const document = await project.open('src/App.vue', text);
			const position = document.positionAt(places[0]!);
			for (const context of [{ triggerKind: 2, triggerCharacter: '<' }, { triggerKind: 1 }] as const) {
				const list: CompletionList | null = await vueserver.connection.sendRequest('textDocument/completion', {
					textDocument: { uri: document.uri },
					position,
					context,
				});
				assert.strictEqual(list?.isIncomplete, true);
				const items = list.items.filter(item => /^pk/i.test(item.label));
				assert.deepStrictEqual(items.map(item => item.label).sort(), files);
				for (const item of items) {
					const [, , , statement] = components.find(([name]) => name === item.label)!;
					assert.strictEqual(
						applyImport(document, await vueserver.sendCompletionResolveRequest(item)),
						text.replace('const a', `${statement}\n\nconst a`),
					);
				}
			}
			// an editor asks again at the next key
			const next = tag('P');
			const items = await completeInTemplate(await project.open('src/App.vue', next.text), next.places[0]!);
			for (const [name, source] of components) {
				assert.deepStrictEqual(
					items.filter(item => item.label === name).map(item => item.labelDetails?.description),
					[source],
				);
			}
		});

		test('a letter that is the name of an element has the list of that letter', async () => {
			const project = createProject({ ...componentPackages, ...componentFiles });
			const { text, places } = tag('p');
			const document = await project.open('src/App.vue', text);
			assert.ok(findItem(await completeInTemplate(document, places[0]!), 'PkButton', 'pk-ui'));
		});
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
