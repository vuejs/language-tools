import { createRequire } from 'node:module';
import * as path from 'node:path';
import { run } from '../index.js';

const require = createRequire(import.meta.url);

/**
 * @param typescript the package that provides `tsc`: `typescript`, or an alias of the `typescript` of npm, which the
 * override of `typescript` in `pnpm-workspace.yaml` does not reach
 * @param start what runs this `tsc`: vue-tsc
 */
export function runTsc(projectName: string, typescript = 'typescript', start: (tscPath: string) => void = run) {
	const consoleOutput: string[] = [];
	const originalConsoleLog = process.stdout.write;
	const originalArgv = process.argv;
	const originalExit = process.exit;
	// tsc ends with process.exit(): make it an exception, caught below, so that the test runner survives it
	const exit = new Error('process.exit');
	let exitCode: string | number | null | undefined;
	process.exit = (code => {
		exitCode = code;
		throw exit;
	}) as typeof process.exit;
	process.stdout.write = output => {
		// the lines of a message end as the system's do
		consoleOutput.push(String(output).trim().replaceAll('\r\n', '\n'));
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
			`${typescript}/lib/tsc`,
			{ paths: [path.resolve(import.meta.dirname, '../../../test-workspace')] },
		);
		start(tscPath);
	}
	catch (err) {
		// anything but tsc's own exit is a crash: it must fail the test, not look like a clean run
		if (err !== exit) {
			throw err;
		}
	}
	finally {
		process.stdout.write = originalConsoleLog;
		process.argv = originalArgv;
		process.exit = originalExit;
	}
	return { output: consoleOutput, exitCode };
}
