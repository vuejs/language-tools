import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { inferFallthroughTargets } from '../../component-meta/lib/inferComponentTypes.js';
import { generate, repositoryRoot } from './utils.ts';

// A component whose attributes fall through names what receives them, and that link is followed level by level.
// The generated code that names it refers to types of other scopes (the template, the setup function, the block of
// a `v-if` branch); a name that does not resolve there is `any` without a diagnostic, and with it every attribute
// is accepted. So for every component of the corpus that opts in: the type of the component has the link exactly
// when its generated code writes one, and no target of the link is `any`, at any level.
const corpusRoot = path.join(repositoryRoot, 'test-workspace/tsc');
const optInRE = /<!--\s*@fallthroughAttributes\s+true\s*-->/;
const linkRE = /\b__VLS_(?:fallthrough|ft): /;

/** Known wrong: each fails until its link is right. [path under test-workspace/tsc, what is wrong] */
const openBugs: [file: string, bug: string][] = [
	// pinned at their users by the open bugs of the same fixtures in `corpus.spec.ts`
	[
		'fallthroughAttributes_cycles/generic-self-alias.vue',
		'a generic component that imports itself through a path alias: its root, its own call, is part of its type',
	],
	[
		'fallthroughAttributes_cycles/is-self.vue',
		'`<component :is="Self">` as the root: the link copies the link being declared',
	],
];

let problems: Map<string, string[]> | undefined;

test('the fallthrough link of every component that opts in', async () => {
	problems = await collectProblems();
	const open = new Set<string>(openBugs.map(([file]) => file));
	assert.deepStrictEqual(
		Object.fromEntries([...problems].filter(([file, list]) => list.length && !open.has(file))),
		{},
	);
	// the shapes whose link was `any` once are in the corpus
	for (
		const file of [
			'fallthroughAttributes_definitions/two-scripts.vue',
			'fallthroughAttributes_roots/v-if-component-root.vue',
			'fallthroughAttributes_definitions/generic.vue',
			'fallthroughAttributes_roots/is-with-component.vue',
			'fallthroughAttributes_roots/two-receivers.vue',
			// a component that renders itself: its own type was `any`
			'fallthroughAttributes_definitions/self.vue',
			'fallthroughAttributes_definitions/self-by-name.vue',
		]
	) {
		assert.deepStrictEqual(problems.get(file), [], file);
	}
});

for (const [file, bug] of openBugs) {
	test(`open bug: the fallthrough link of ${file} (${bug})`, { expectFailure: true }, () => {
		assert.deepStrictEqual(problems!.get(file), []);
	});
}

async function collectProblems() {
	const ts = {
		...await import('typescript/ast'),
		...await import('typescript/async'),
	};
	const isAny = (type: { flags: number }) => !!(type.flags & ts.TypeFlags.Any);
	// the projects that have a component that opts in, with these components
	const projects = new Map<string, string[]>();
	for (const projectName of fs.readdirSync(corpusRoot).sort()) {
		const projectRoot = path.join(corpusRoot, projectName);
		if (!fs.existsSync(path.join(projectRoot, 'tsconfig.json'))) {
			continue;
		}
		const files = fs.readdirSync(projectRoot, { recursive: true, encoding: 'utf8' })
			.filter(file => file.endsWith('.vue') && optInRE.test(fs.readFileSync(path.join(projectRoot, file), 'utf8')))
			.map(file => `${projectName}/${file.replaceAll('\\', '/')}`)
			.sort();
		if (files.length) {
			projects.set(`${corpusRoot.replaceAll('\\', '/')}/${projectName}/tsconfig.json`, files);
		}
	}

	const result = new Map<string, string[]>();
	const api = new ts.API({ cwd: corpusRoot, runExternalCode: true });
	try {
		// one snapshot for all of them: the projects share the files of the libraries
		const snapshot = await api.createSnapshot({ openProjects: [...projects.keys()] });
		for (const [tsconfig, files] of projects) {
			const { checker } = snapshot.getConfiguredProject(tsconfig)!;
			for (const file of files) {
				const fileName = `${corpusRoot.replaceAll('\\', '/')}/${file}`;
				const writesLink = linkRE.test(generate(fileName, fs.readFileSync(fileName, 'utf8')).text);
				const moduleSymbol = await checker.getSymbolOfSourceFile(fileName);
				const component = (await checker.getExportsOfModule(moduleSymbol!)).find(e => e.name === 'default');
				const targets = await inferFallthroughTargets(checker, await checker.getTypeOfSymbol(component!));
				result.set(file, [
					...writesLink === !!targets.length
						? []
						: [writesLink ? 'the link is written and not found' : 'a link is found and not written'],
					...targets.flatMap(({ target }, i) => isAny(target) ? [`target ${i} is any`] : []),
				]);
			}
		}
	}
	finally {
		await api.close();
	}
	return result;
}
