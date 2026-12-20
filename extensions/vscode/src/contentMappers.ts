import * as path from 'node:path';

/**
 * Content mappers for files outside any tsconfig, registered with TypeScript and passed to the language
 * server. Each contribution runs its own mapper process, since the host keys processes by contribution.
 */
export const inferredContentMappers = [
	{
		package: '@vue/content-mapper',
		extensions: ['.vue'],
		options: { languageFeatures: true, target: 99, format: 'sfc' },
	},
	{
		package: '@vue/content-mapper',
		extensions: ['.vue.md'],
		options: { languageFeatures: true, target: 99, format: 'vitepress' },
	},
];

/**
 * The inferred project contributions of the Content Mapper bundled in the extension at `extensionPath`. It runs in the
 * directory of the `package.json` of the TypeScript that the TypeScript 7 extension runs, from which that package
 * resolves under its own name, so that the mapper reads files with the TS 7.1 that checks them.
 */
export function createInferredContentMapperContributions(
	extensionPath: string,
	version: string,
	typescriptPackageJsonPath: string,
) {
	const cwd = path.dirname(typescriptPackageJsonPath);
	return inferredContentMappers.map(({ package: name, extensions, options }) => ({
		extensions,
		inferredProjectContribution: {
			options,
			manifest: {
				name,
				version,
				exec: [
					process.execPath,
					path.join(extensionPath, 'dist', 'content-mapper-server.js'),
				],
				cwd,
				dynamicConfig: true,
			},
		},
	}));
}
