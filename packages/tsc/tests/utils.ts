import { createRequire } from 'node:module';
import * as path from 'node:path';
import { run } from '../index.js';

const require = createRequire(import.meta.url);

export function runTsc(projectName: string) {
	const consoleOutput: string[] = [];
	const originalConsoleLog = process.stdout.write;
	const originalArgv = process.argv;
	const originalExit = process.exit;
	// tsc ends with process.exit(): make it an exception, caught below, so that the test runner survives it
	process.exit = (code => {
		throw new Error(`process.exit unexpectedly called with "${code}"`);
	}) as typeof process.exit;
	process.stdout.write = output => {
		consoleOutput.push(String(output).trim());
		return true;
	};
	process.argv = [
		// node and the script only: the test runner leaves its own arguments in process.argv
		...originalArgv.slice(0, 2),
		'--build',
		path.resolve(import.meta.dirname, `../../../test-workspace/${projectName}`),
		'--pretty',
		'false',
	];
	try {
		const tscPath = require.resolve(
			`typescript/lib/tsc`,
			{ paths: [path.resolve(import.meta.dirname, '../../../test-workspace')] },
		);
		run(tscPath);
	}
	catch {}
	process.stdout.write = originalConsoleLog;
	process.argv = originalArgv;
	process.exit = originalExit;
	return consoleOutput;
}
