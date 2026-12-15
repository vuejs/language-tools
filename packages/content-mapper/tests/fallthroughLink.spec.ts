import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { inferFallthroughTargets } from '../../component-meta/lib/inferComponentTypes.js';
import { resolveVueCompilerOptions } from '../lib/options/compilerOptions.js';
import { generate, repositoryRoot } from './utils.ts';

// A component whose attributes fall through names what receives them, and that link is followed level by level.
// The generated code that names it refers to types of other scopes (the template, the setup function, the block of
// a `v-if` branch); a name that does not resolve there is `any` without a diagnostic, and with it every attribute
// is accepted. So for every component of the corpus: the type of the component has the link exactly when its
// generated code writes one that names a receiver, and no target of the link is `any`, at any level.
const corpusRoot = path.join(repositoryRoot, 'test-workspace/tsc');
// not `never`, which a component that nothing receives the attributes of writes: it has no target; and not the
// lookup types of a generic component, which read the link (`infer`)
const linkRE = /\b__VLS_(?:fallthrough|ft): (?!never\b|infer\b)/;

/**
 * Components whose root is a tag that names nothing (which is reported there), `<component>` without `is`, or an
 * import of type `any`, which the link names by itself: the target is `any` by the type of the root, not by a name of
 * the generated code that does not resolve, and takes any attribute. Each must have exactly that problem. A root that
 * is a binding or a registered component of type `any`, or a function (a functional component), is plain data.
 */
const anyRoots = [
	'#2225/main.vue',
	'#2646/main.vue',
	'#3121/main.vue',
	'#3539/main.vue',
	'#5840/main.vue',
	'#5899/main.vue',
	'fallthroughAttributes_rootKinds/w-custom-el.vue',
	'fallthroughAttributes_rootKinds/w-intrinsic-el.vue',
	'fallthroughAttributes_rootKinds/w-is-none.vue',
	'fallthroughAttributes_rootKinds/w-untyped.vue',
	'fallthroughAttributes_unseen/over-untyped.vue',
	'unknownComponent/main.vue',
];
/** Components whose root is one of those, one level down. */
const anyRootsBelow = [
	'fallthroughAttributes_rootKinds/w-two-untyped.vue',
];
/** Components whose only root is the component itself, by its name: the link is written, and names nothing. */
const selfRoots = [
	'defineOptions/child.vue',
];

/** Known wrong: each fails until its link is right. [path under test-workspace/tsc, what is wrong] */
const openBugs: [file: string, bug: string][] = [
	// pinned at their users by the open bugs of the same fixtures in `corpus.spec.ts`
	[
		'fallthroughAttributes_cycles/is-self.vue',
		'`<component :is="Self">` as the root: the link copies the link being declared',
	],
];

let problems: Map<string, string[]> | undefined;

test('the fallthrough link of every component', async () => {
	problems = await collectProblems();
	const listed = new Set<string>([...openBugs.map(([file]) => file), ...anyRoots, ...anyRootsBelow, ...selfRoots]);
	assert.deepStrictEqual(
		Object.fromEntries([...problems].filter(([file, list]) => list.length && !listed.has(file))),
		{},
	);
	for (const file of anyRoots) {
		assert.deepStrictEqual(problems.get(file), ['target 0 is any'], file);
	}
	for (const file of anyRootsBelow) {
		assert.deepStrictEqual(problems.get(file), ['target 1 is any'], file);
	}
	for (const file of selfRoots) {
		assert.deepStrictEqual(problems.get(file), ['the link is written and not found'], file);
	}
	// the components of the corpus, but for the few that are in no project
	assert.ok(problems.size > 700, `${problems.size} components`);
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
			// a generic component that imports itself through a path alias: its own call was part of its type
			'fallthroughAttributes_cycles/generic-self-alias.vue',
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
	// the projects with their components
	const projects = new Map<string, string[]>();
	const options = new Map<string, ReturnType<typeof resolveVueCompilerOptions>>();
	for (const projectName of fs.readdirSync(corpusRoot).sort()) {
		const projectRoot = path.join(corpusRoot, projectName);
		const configFileName = path.join(projectRoot, 'tsconfig.json');
		if (!fs.existsSync(configFileName)) {
			continue;
		}
		// the options of the project, as `generatedNames.spec.ts` reads them: a `tsconfig.json` may have comments
		const config = fs.readFileSync(configFileName, 'utf8').replace(/^\s*\/\/.*$/gm, '');
		options.set(
			`${corpusRoot.replaceAll('\\', '/')}/${projectName}/tsconfig.json`,
			resolveVueCompilerOptions(
				fileName => fs.existsSync(fileName) ? fs.readFileSync(fileName, 'utf8') : undefined,
				projectRoot,
				{ target: 99, ...JSON.parse(config).contentMappers?.[0]?.options },
			),
		);
		const files = fs.readdirSync(projectRoot, { recursive: true, encoding: 'utf8' })
			.filter(file => file.endsWith('.vue'))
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
				const moduleSymbol = await checker.getSymbolOfSourceFile(fileName);
				// a file that the project does not include
				if (!moduleSymbol) {
					continue;
				}
				const writesLink = linkRE.test(
					generate(fileName, fs.readFileSync(fileName, 'utf8'), options.get(tsconfig)).text,
				);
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
