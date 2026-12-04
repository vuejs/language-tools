import type { Rule } from '@tsslint/config';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Every rule in lint/ is run on its fixture tests/lint/fixtures/<rule>.ts. The lines it reports must be
// exactly the lines marked `// BAD`; each fixture also has at least one valid line marked `// ok`.

const lintDir = path.resolve(import.meta.dirname, '../lint');
const fixturesDir = path.resolve(import.meta.dirname, 'lint/fixtures');
const rules = fs.readdirSync(lintDir).filter(f => f.endsWith('-rule.ts')).map(f => f.slice(0, -'-rule.ts'.length));

const config = ts.getParsedCommandLineOfConfigFile(path.join(fixturesDir, 'tsconfig.json'), {}, {
	...ts.sys,
	onUnRecoverableConfigFileDiagnostic: diagnostic => {
		throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
	},
})!;
const program = ts.createProgram(config.fileNames, config.options);

for (const name of rules) {
	test(`lint rule ${name}`, async () => {
		const fixture = path.join(fixturesDir, name + '.ts');
		assert.ok(fs.existsSync(fixture), `lint/${name}-rule.ts has no fixture ${path.relative(process.cwd(), fixture)}`);
		// TypeScript keys source files by forward-slash paths, also on Windows
		const file = program.getSourceFile(fixture.replace(/\\/g, '/'))!;
		const lines = file.text.split('\n');
		const expected = lines.flatMap((line, i) => line.includes('// BAD') ? [i + 1] : []);
		assert.ok(expected.length, 'the fixture has no line marked // BAD');
		assert.ok(lines.some(line => line.includes('// ok')), 'the fixture has no line marked // ok');

		const rule: Rule = (await import(pathToFileURL(path.join(lintDir, name + '-rule.ts')).href)).default;
		const reported = new Set<number>();
		const reporter = new Proxy({}, { get: () => () => reporter });
		rule({
			typescript: ts,
			program,
			file,
			report(_message, start) {
				reported.add(file.getLineAndCharacterOfPosition(start).line + 1);
				return reporter as ReturnType<Parameters<Rule>[0]['report']>;
			},
		});
		assert.deepEqual([...reported].sort((a, b) => a - b), expected);
	});
}
