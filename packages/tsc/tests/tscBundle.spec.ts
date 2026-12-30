import { runTsc as startTsc } from '@volar/typescript/lib/quickstart/runTsc.js';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { runTsc } from './utils.ts';

// The `ts` of the plugins in vue-tsc is not the `typescript` module: it looks a name up in the `tsc` that the user
// installed, which has only the part of the API that tsc itself uses, a different part in each version. Any other name
// is a ReferenceError there, although it is in the types: `node.kind` has to be compared instead of calling a missing
// `ts.isX`, and the value of a missing enum written as `1 satisfies ts.ScriptKind.JS`.
//
// These are the oldest supported version and the newest of each major: a name that all of them have was in every
// version between them too (checked for each release from 5.0.2 to 6.0.3).
const bundles = ['typescript-5.0', 'typescript-5', 'typescript-6'];

const root = path.resolve(import.meta.dirname, '../../..');
const require = createRequire(import.meta.url);
const readers = getReadersOfNames([
	require.resolve('../index.js'),
	require.resolve('../../language-plugin-pug/index.js'),
]);

for (const bundle of bundles) {
	test(`the tsc of ${bundle} has every name that vue-tsc reads from it`, () => {
		assert.deepEqual(getMissingNames(bundle).map(name => `ts.${name}: ${[...readers.get(name)!].join(', ')}`), []);
	});
}

/** The names that the compiled code of vue-tsc reads from `ts`, that of Volar.js included, and the files that do. */
function getReadersOfNames(entries: string[]) {
	const readers = new Map<string, Set<string>>();
	const files = new Set(entries);
	for (const file of files) {
		const { resolve } = createRequire(file);
		const sourceFile = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
		ts.forEachChild(sourceFile, function visit(node) {
			if (ts.isCallExpression(node)) {
				const [request] = node.arguments;
				if (
					request && ts.isStringLiteral(request)
					&& isNamed(node.expression, 'require', 'resolve')
					&& /^(\.|@volar\/|@vue\/language-)/.test(request.text)
				) {
					files.add(resolve(request.text));
				}
			}
			else if (ts.isPropertyAccessExpression(node) && isNamed(node.expression, 'ts')) {
				const name = ts.idText(node.name);
				if (!readers.has(name)) {
					readers.set(name, new Set());
				}
				readers.get(name)!.add(path.relative(root, file));
			}
			ts.forEachChild(node, visit);
		});
	}
	assert.ok(readers.size, 'the compiled code is not read');
	return readers;
}

function isNamed(node: ts.Expression, ...names: string[]) {
	return ts.isIdentifier(node) && names.includes(ts.idText(node))
		|| ts.isPropertyAccessExpression(node) && names.includes(ts.idText(node.name));
}

/** Reads the names from the object that Volar.js gives the plugins when it runs this `tsc`. */
function getMissingNames(typescript: string) {
	let missing: string[] | undefined;
	const { output } = runTsc('tsconfigProject', typescript, tscPath =>
		startTsc(
			tscPath,
			{ extraSupportedExtensions: ['.vue'], extraExtensionsToRemove: [] },
			bundle => {
				missing = [...readers.keys()].filter(name => {
					try {
						return bundle[name as keyof typeof bundle] === undefined;
					}
					catch {
						return true;
					}
				});
				return process.exit();
			},
		));
	assert.ok(missing, `tsc created no program: ${output.join('\n')}`);
	return missing;
}
