// TRANSITION: the specs are moving from vitest to the Node.js test runner (as master did in #6437).
// A spec listed in tests/vitest-specs.json runs under vitest, every other spec under the Node.js runner;
// no spec runs under both. When that list is empty, this file, the list, vitest.config.ts and the vitest
// dependency are removed and `npm test` becomes master's `node --test` command.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const glob = (patterns: string[]) =>
	patterns.flatMap(pattern => {
		const files = fs.globSync(pattern, { cwd: root }).map(file => file.replace(/\\/g, '/')).sort();
		if (!files.length) {
			throw new Error(`no spec matches ${pattern}`);
		}
		return files;
	});

const all = glob(['packages/*/tests/**/*.spec.ts', 'extensions/*/tests/**/*.spec.ts', 'tests/**/*.spec.ts']);
const onVitest = new Set(glob(JSON.parse(fs.readFileSync(path.resolve(root, 'tests/vitest-specs.json'), 'utf8'))));
const onNode = all.filter(file => !onVitest.has(file));
if (onNode.length + onVitest.size !== all.length) {
	throw new Error('tests/vitest-specs.json lists a file that is not a spec');
}
console.log(`${all.length} spec files: ${onNode.length} under node:test, ${onVitest.size} under vitest`);
if (process.argv.includes('--list')) {
	process.exit(0);
}

const run = (args: string[]) => {
	const { status } = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
	if (status !== 0) {
		process.exit(status ?? 1);
	}
};
run([
	'--test',
	'--test-isolation=none',
	'--test-concurrency=1',
	'--import',
	'./extensions/vscode/scripts/strip-node-modules-types.mjs',
	...onNode,
]);
run(['node_modules/vitest/vitest.mjs', 'run']);
