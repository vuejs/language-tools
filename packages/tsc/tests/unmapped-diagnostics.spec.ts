import type { ServiceScriptReader } from '@volar/typescript';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '../../..');

const require = createRequire(import.meta.url);
const transform = require('@volar/typescript/lib/node/transform.js');

test('no unmapped diagnostics', () => {
	const originalTransform = transform.transformDiagnostic;
	const originalExit = process.exit;
	const originalArgv = process.argv;
	const unmapped: string[] = [];

	transform.transformDiagnostic = function(
		getServiceScript: ServiceScriptReader,
		diagnostic: {
			file?: { fileName: string; text: string };
			start?: number;
			length?: number;
			code: number;
			messageText: string | { messageText: string };
		},
		program: unknown,
		isTsc: boolean,
	) {
		const result = originalTransform(getServiceScript, diagnostic, program, isTsc);
		if (
			result === undefined
			&& diagnostic.file
			&& diagnostic.start !== undefined
			&& diagnostic.length !== undefined
		) {
			const [serviceScript, targetScript] = getServiceScript(diagnostic.file.fileName);
			if (serviceScript) {
				let mapped = false;
				for (
					const _ of transform.toSourceRanges(
						undefined,
						serviceScript,
						targetScript,
						diagnostic.start,
						diagnostic.start + diagnostic.length,
						true,
						() => true,
					)
				) {
					mapped = true;
					break;
				}
				if (!mapped) {
					// the files of `tsc` have no `getLineAndCharacterOfPosition`
					const lines = diagnostic.file.text.slice(0, diagnostic.start).split('\n');
					const msg = typeof diagnostic.messageText === 'string'
						? diagnostic.messageText
						: diagnostic.messageText.messageText;
					unmapped.push(
						`${diagnostic.file.fileName.replace(root + '/', '')}:${lines.length}:${
							lines.at(-1)!.length + 1
						} TS${diagnostic.code} ${msg}`,
					);
				}
			}
		}
		return result;
	};

	class ExitError extends Error {}

	try {
		process.exit = ((code?: number) => {
			throw new ExitError(String(code));
		}) as typeof process.exit;

		const { run } = require('../index.js');
		process.argv = [
			process.argv[0]!,
			'vue-tsc',
			'--build',
			path.join(root, 'test-workspace/tsc'),
			'--pretty',
			'false',
		];
		run();
	}
	catch (err) {
		if (!(err instanceof ExitError)) {
			throw err;
		}
	}
	finally {
		process.exit = originalExit;
		process.argv = originalArgv;
		transform.transformDiagnostic = originalTransform;
	}

	const uniq = [...new Set(unmapped)];
	if (uniq.length > 0) {
		const byCode = new Map<string, number>();
		for (const line of uniq) {
			const code = /TS(\d+)/.exec(line)?.[1] ?? '?';
			byCode.set(code, (byCode.get(code) ?? 0) + 1);
		}
		const summary = [
			`Found ${uniq.length} unmapped diagnostics (expect 0):`,
			...[...byCode.entries()]
				.sort((a, b) => b[1] - a[1])
				.map(([code, count]) => `  TS${code}: ${count}`),
			'',
			'Sample:',
			...uniq.slice(0, 30),
		].join('\n');
		throw new Error(summary);
	}
});
