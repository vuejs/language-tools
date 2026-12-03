import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, describe, test } from 'node:test';
import { registerModuleTransform, reloadModuleExports } from '../out/registerModuleTransform.js';

const require = createRequire(import.meta.url);

const tempDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-module-transform-')));

// how esbuild bundles a CommonJS entry: every export is a getter-only, non-configurable property
const esbuildModule = `
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
	for (var name in all) {
		__defProp(target, name, { get: all[name], enumerable: true });
	}
};
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === 'object' || typeof from === 'function') {
		for (let key of __getOwnPropNames(from)) {
			if (!__hasOwnProp.call(to, key) && key !== except) {
				__defProp(to, key, {
					get: () => from[key],
					enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable,
				});
			}
		}
	}
	return to;
};
var __toCommonJS = mod => __copyProps(__defProp({}, '__esModule', { value: true }), mod);

var extension_exports = {};
__export(extension_exports, { activate: () => activate });
module.exports = __toCommonJS(extension_exports);

function activate() {
	return 'ORIGINAL';
}
`;

// how the TypeScript extension was bundled before 1.110: ts-loader output, where the exports are
// writable data properties next to the non-writable `__esModule` marker of the CommonJS tsc emit
const webpackModule = `
Object.defineProperty(exports, '__esModule', { value: true });
exports.activate = function activate() {
	return 'ORIGINAL';
};
`;

after(() => {
	fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('reloadModuleExports', () => {
	test('swaps writable exports in place', () => {
		const { fileName, exports } = loadModule('webpack.js', webpackModule);

		const { writable, enumerable } = Object.getOwnPropertyDescriptor(exports, '__esModule')!;
		assert.deepStrictEqual({ writable, enumerable }, {
			writable: false,
			enumerable: false,
		});
		assert.strictEqual(reload(fileName), true);
		assert.strictEqual(exports.activate(), 'PATCHED');
	});

	test('bails out on getter-only exports', () => {
		const { fileName, exports } = loadModule('esbuild.js', esbuildModule);

		const descriptor = Object.getOwnPropertyDescriptor(exports, 'activate')!;
		assert.strictEqual(typeof descriptor.get, 'function');
		assert.ok('set' in descriptor);
		assert.deepStrictEqual({ set: descriptor.set, configurable: descriptor.configurable }, {
			set: undefined,
			configurable: false,
		});
		assert.strictEqual(reload(fileName), false);
		assert.strictEqual(exports.activate(), 'ORIGINAL');
	});

	test('reports success for a module that is not loaded yet', () => {
		const fileName = path.join(tempDir, 'unloaded.js');
		fs.writeFileSync(fileName, webpackModule);

		assert.strictEqual(reload(fileName), true);
	});
});

function loadModule(name: string, source: string) {
	const fileName = path.join(tempDir, name);
	fs.writeFileSync(fileName, source);
	const exports = require(fileName);
	assert.strictEqual(exports.activate(), 'ORIGINAL');
	return { fileName, exports };
}

function reload(fileName: string) {
	const deregister = registerModuleTransform(fileName, text => text.replace(`'ORIGINAL'`, `'PATCHED'`));
	try {
		return reloadModuleExports(fileName);
	}
	finally {
		deregister();
		delete require.cache[fileName];
	}
}
