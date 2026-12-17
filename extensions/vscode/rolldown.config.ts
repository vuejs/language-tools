import * as fs from 'node:fs';
import * as path from 'node:path';
import { defineConfig } from 'rolldown';

const submoduleDirs = ['volar.js', 'services'].map(dir => path.resolve(__dirname, '../..', dir) + path.sep);

export default defineConfig({
	input: {
		'extension': './src/extension.ts',
		'language-server': './node_modules/@vue/language-server/index.ts',
		'content-mapper-server': '../../packages/content-mapper/server.ts',
	},
	output: {
		format: 'cjs',
		minify: true,
	},
	transform: {
		define: {
			'process.env.NODE_ENV': '"production"',
		},
	},
	checks: {
		eval: false,
	},
	external: ['vscode'],
	plugins: [
		{
			name: 'clean',
			buildStart() {
				fs.rmSync(path.resolve(__dirname, './dist'), { recursive: true, force: true });
			},
		},
		{
			// the bundles read these beside `dist/`, as the modules of the packages read them beside their own directory
			name: 'copy-files',
			buildEnd() {
				for (
					const [source, target] of [
						['../../packages/content-mapper/types', './types'],
						['../../packages/language-service/data', './data'],
					]
				) {
					const targetDir = path.resolve(__dirname, target);
					fs.rmSync(targetDir, { recursive: true, force: true });
					fs.cpSync(path.resolve(__dirname, source), targetDir, { recursive: true });
				}
			},
		},
		{
			name: 'umd2esm',
			resolveId: {
				filter: {
					id: /^(vscode-.*-languageservice|vscode-languageserver-types|jsonc-parser)$/,
				},
				handler(source, importer) {
					const pathUmdMay = require.resolve(source, { paths: [importer!] });
					// Call twice the replace is to solve the problem of the path in Windows
					const pathEsm = pathUmdMay.replace('/umd/', '/esm/').replace('\\umd\\', '\\esm\\');
					return { id: pathEsm };
				},
			},
		},
		{
			// The volar.js and services submodules keep their sources next to the output, and their
			// sources are not isolatedModules-safe: bundle the JS that `npm run build:volar` and `npm run build:services` emit.
			name: 'submodules',
			resolveId(source, importer) {
				if (!importer) {
					return;
				}
				const fromSubmodule = submoduleDirs.some(dir => path.normalize(importer).startsWith(dir));
				if (
					source.startsWith('@volar/') || source.startsWith('volar-service-')
					|| (fromSubmodule && source.startsWith('.'))
				) {
					return { id: require.resolve(source, { paths: [path.dirname(importer)] }) };
				}
			},
		},
		{
			name: 'typescript',
			resolveId: {
				filter: {
					id: /^typescript(\/|$)/,
				},
				handler(source) {
					return { id: source, external: true };
				},
			},
		},
	],
});
