import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);

describe('vscode', () => {
	test.skip('vscode versions should be consistent ', () => {
		const languageClientVersion = require('vscode-languageclient/package.json').engines.vscode;
		const typesVersion = require('../package.json').devDependencies['@types/vscode'];
		const enginesVersion = require('../package.json').engines.vscode;

		assert.strictEqual(typesVersion, languageClientVersion);
		assert.strictEqual(enginesVersion, languageClientVersion);
	});
});
