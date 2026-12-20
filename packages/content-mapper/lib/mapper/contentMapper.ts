import { computed } from 'alien-signals';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { generateAfterFailure, useServiceScript } from '../codegen/index.js';
import { type CodegenPlugin, loadCodegenPlugins } from '../codegen/plugin.js';
import { createIRPipeline } from '../ir/irPipeline.js';
import { createVueSource, type VueSource } from '../ir/vueSource.js';
import { readFileIfExists } from '../options/readFileIfExists.js';
import type {
	OpenProjectParams,
	OpenProjectResult,
	OptionDiagnostic,
	TransformDiagnostic,
	TransformParams,
	TransformResult,
} from '../protocol.js';
import { toTransformResult } from '../result/transformResult.js';
import type { IRPipeline, SourceSnapshot, TypeScript, VueCompilerOptions, VuePluginError } from '../types.js';
import { findTypeScriptPackageJson, loadTypeScript, type ResolvedTypeScript } from '../typescript/loadTypeScript.js';
import { getProjectDirectory, resolveMapperOptions } from './mapperOptions.js';
import { failedGenerationCode, missingTypeScriptCode, OptionDiagnosticCode } from './optionDiagnostics.js';

interface ProjectConfiguration {
	ts: TypeScript;
	pipeline: IRPipeline;
	languageFeatures: boolean;
	vueOptions: VueCompilerOptions;
	pluginFiles: string[];
	/** The directory that the options resolve from, which the codegen plugins get. */
	projectDirectory: string;
	/** The `codegen` exports of the entries of `plugins`, in order. */
	codegenPlugins: CodegenPlugin[];
	/** Why entries of `plugins`, or the `format`, have no effect. */
	pluginErrors: VuePluginError[];
}

/** A project from which no TS 7.1 resolves: each of its files is empty and reports why. */
interface ProjectWithoutTypeScript {
	missingTypeScript: TransformDiagnostic;
}

interface FileState {
	project: ProjectState;
	fileName: string;
	source: VueSource;
	getResult: () => TransformResult;
}

/**
 * How many files keep what their last transform computed, about 0.4 MB each. The host asks for a file again only when
 * its text changes, so this only serves the files that are being edited: their next transform computes what changed.
 */
const maxFileStates = 16;

interface ProjectState {
	params: OpenProjectParams;
	configurations: Map<string, ProjectConfiguration | ProjectWithoutTypeScript>;
}

export interface ContentMapperFrontend {
	/** Human-readable mapper name, used in internal error messages. */
	name: string;
	/** Prefix for mapper-authored diagnostics, e.g. `error vue@1.0.0(1): ...`. */
	diagnosticSource?: string;
	/** Validates the mapper entry's `options`, reported to the host as `optionDiagnostics`. */
	toOptionDiagnostics?: (options: Record<string, unknown> | undefined) => OptionDiagnostic[];
}

export interface ContentMapper {
	readonly name: string;
	readonly diagnosticSource: string;
	openProject(params: OpenProjectParams): OpenProjectResult;
	closeProject(projectHandle: string): void;
	transform(params: TransformParams): TransformResult;
}

/**
 * Creates the project configuration and transform pipeline of the Vue content mapper. Files reach
 * it because the host registered their extensions; the entry's `format` option decides how they are
 * parsed (`"sfc"` by default, `"vitepress"` for VitePress markdown, or `"petite-vue"` for petite-vue HTML).
 */
export function createContentMapper(frontend: ContentMapperFrontend): ContentMapper {
	const projects = new Map<string, ProjectState>();
	/** The states of the files of all projects, the last transformed one at the end. */
	let fileStates: FileState[] = [];

	function openProject(params: OpenProjectParams): OpenProjectResult {
		const state: ProjectState = {
			params,
			configurations: new Map(),
		};
		projects.set(params.projectHandle, state);

		// The entry's options arrive in `params`, but resolving `target: 'auto'` and the entry's `plugins`
		// still reads dynamic inputs, so the configuration is always created through the watching host.
		const watchedFiles = new Set<string>();
		const configuration = createConfiguration(state, params.configFileName, watchedFiles);
		const optionDiagnostics = frontend.toOptionDiagnostics?.(params.options) ?? [];
		if ('missingTypeScript' in configuration) {
			return {
				// what the files report names what resolves from the project, and nothing else of it is read
				configIdentity: createHash('sha256').update(configuration.missingTypeScript.messageText).digest('hex'),
				watchedFiles: [...watchedFiles].sort(),
				optionDiagnostics,
			};
		}
		return {
			configIdentity: createIdentity(params, configuration),
			watchedFiles: [...watchedFiles].sort(),
			optionDiagnostics: [
				...optionDiagnostics,
				...configuration.pluginErrors.map(error => toPluginDiagnostic(params.options, error)),
			],
		};
	}

	function closeProject(projectHandle: string) {
		const state = projects.get(projectHandle);
		projects.delete(projectHandle);
		fileStates = fileStates.filter(({ project }) => project !== state);
	}

	function transform(params: TransformParams): TransformResult {
		const state = projects.get(params.projectHandle);
		if (!state) {
			throw new Error(`Unknown ${frontend.name} project handle: ${params.projectHandle}`);
		}

		const configuration = getConfiguration(state);
		if ('missingTypeScript' in configuration) {
			// empty, as TypeScript takes a file that a content mapper failed to transform
			return { text: '', extension: '.ts', mappings: [], diagnostics: [configuration.missingTypeScript] };
		}
		const snapshot = createSnapshot(params.content);
		const createSource = () =>
			createVueSource(
				configuration.ts,
				configuration.vueOptions,
				configuration.pipeline,
				params.fileName,
				snapshot,
			);
		// out of the list during the transform: a transform that throws leaves no state
		const index = fileStates.findIndex(({ project, fileName }) => project === state && fileName === params.fileName);
		let [file] = index >= 0 ? fileStates.splice(index, 1) : [];
		if (file) {
			file.source.update(snapshot);
		}
		else {
			const source = createSource();
			const getServiceScript = useServiceScript(configuration.ts, source, configuration.codegenPlugins);
			file = {
				project: state,
				fileName: params.fileName,
				source,
				getResult: computed(() =>
					toTransformResult(
						getServiceScript(),
						source.ir,
						source.ir.content,
						configuration.languageFeatures,
					)
				),
			};
		}
		try {
			const result = file.getResult();
			fileStates.push(file);
			if (fileStates.length > maxFileStates) {
				fileStates.shift();
			}
			return result;
		}
		catch (error) {
			// A computed section that throws throws for each computed that reads it, out of their getters, and then holds
			// no value until its inputs change: the next transform of the file creates its sections again.
			const { source, script, unreported } = generateAfterFailure(
				configuration.ts,
				createSource,
				configuration.codegenPlugins,
				error,
			);
			const result = toTransformResult(script, source.ir, source.ir.content, configuration.languageFeatures);
			return unreported.length
				? { ...result, diagnostics: unreported.map(toFailureDiagnostic) }
				: result;
		}
	}

	function getConfiguration(state: ProjectState) {
		const configFileName = state.params.configFileName;
		let configuration = state.configurations.get(configFileName);
		if (!configuration) {
			configuration = createConfiguration(state, configFileName);
		}
		return configuration;
	}

	function createConfiguration(
		state: ProjectState,
		configFileName: string,
		watchedFiles?: Set<string>,
	): ProjectConfiguration | ProjectWithoutTypeScript {
		const projectDirectory = getProjectDirectory(configFileName || undefined);
		const typescript = findTypeScriptPackageJson(projectDirectory);
		if (typescript.packageJsonPath === undefined) {
			const configuration = {
				missingTypeScript: toMissingTypeScriptDiagnostic(projectDirectory, typescript),
			};
			state.configurations.set(configFileName, configuration);
			return configuration;
		}
		const readFile = watchedFiles
			? (fileName: string) => {
				const content = readFileIfExists(fileName);
				if (content !== undefined && path.isAbsolute(fileName)) {
					watchedFiles.add(path.normalize(fileName));
				}
				return content;
			}
			: readFileIfExists;
		const { languageFeatures, vueOptions, pluginFiles, pluginErrors } = resolveMapperOptions(
			readFile,
			configFileName || undefined,
			state.params.options,
		);
		const ts = loadTypeScript(typescript.packageJsonPath);
		const pipeline = createIRPipeline(ts, vueOptions);
		const codegen = loadCodegenPlugins(vueOptions, projectDirectory);
		const configuration: ProjectConfiguration = {
			ts,
			pipeline,
			languageFeatures,
			vueOptions,
			pluginFiles,
			projectDirectory,
			codegenPlugins: codegen.plugins,
			pluginErrors: [...pluginErrors, ...pipeline.errors, ...codegen.errors],
		};
		if (watchedFiles) {
			for (const fileName of configuration.pluginFiles) {
				watchedFiles.add(path.normalize(fileName));
			}
		}
		state.configurations.set(configFileName, configuration);
		return configuration;
	}

	/** The diagnostic of each file of a project from which no TS 7.1 resolves: what it lacks, and what to do. */
	function toMissingTypeScriptDiagnostic(
		directory: string,
		{ resolved }: { resolved: ResolvedTypeScript[] },
	): TransformDiagnostic {
		const installedLater = resolved.find(({ exportsAst }) => exportsAst);
		const names = resolved.map(({ name }) => `\`${name}\``).join(' and ');
		const versions = resolved.map(({ version }) => version).join(' and ');
		const found = resolved.length === 0
			? `neither \`typescript\` nor \`@typescript/native\` resolves from ${directory}`
			: resolved.length === 1
			? `the ${names} package that resolves from ${directory} is version ${versions}`
			: `the ${names} packages that resolve from ${directory} are versions ${versions}`;
		return {
			messageText: installedLater
				? `The ${frontend.name} cannot load the TypeScript ${installedLater.version} that resolves from ${directory} as \`${installedLater.name}\`, as happens when it was installed after the ${frontend.name} started. Restart the editor's TypeScript server or \`tsc --watch\`.`
				: `The ${frontend.name} needs TypeScript 7.1 or later from the project, and ${found}. Install \`typescript\` 7.1 or later in the project, or install it as \`@typescript/native\` beside an older \`typescript\` (\`npm i -D @typescript/native@npm:typescript@^7.1\`), then restart the editor's TypeScript server or \`tsc --watch\` if one is running.`,
			start: 0,
			length: 0,
			code: missingTypeScriptCode,
		};
	}

	return {
		name: frontend.name,
		diagnosticSource: frontend.diagnosticSource ?? 'vue',
		openProject,
		closeProject,
		transform,
	};
}

/**
 * Fingerprints the effective configuration rather than the files it was read from, so projects whose
 * configurations resolve the same, e.g. each through its own `node_modules/vue`, share their transforms
 * in the host's cache.
 */
function createIdentity(params: OpenProjectParams, configuration: ProjectConfiguration) {
	const { plugins, isDataAttribute, ...vueOptions } = configuration.vueOptions;
	return createHash('sha256')
		.update(JSON.stringify([
			params.options ?? null,
			configuration.languageFeatures,
			vueOptions,
			// what a codegen plugin generates can depend on the directory, which it gets
			configuration.codegenPlugins.length ? configuration.projectDirectory : null,
			configuration.pluginFiles.map(fileName => {
				const content = readFileIfExists(fileName) ?? null;
				// A package is identified by its version, not by the rest of its manifest
				if (content !== null && path.basename(fileName) === 'package.json') {
					try {
						const { name, version } = JSON.parse(content);
						return `${name}@${version}`;
					}
					catch {}
				}
				return content;
			}),
		]))
		.digest('hex');
}

/** The diagnostic of `error` at its entry of the `plugins` option, or at the `format` option. */
function toPluginDiagnostic(options: OpenProjectParams['options'], error: VuePluginError): OptionDiagnostic {
	if (error.plugin === undefined) {
		return { path: ['format'], messageText: error.message, code: OptionDiagnosticCode.InvalidOptionType };
	}
	const entries = Array.isArray(options?.plugins) ? options.plugins as unknown[] : [];
	const index = entries.findIndex(entry =>
		(typeof entry === 'string' ? entry : (entry as { name?: unknown } | null)?.name) === error.plugin
	);
	return {
		path: index >= 0 ? ['plugins', index] : ['plugins'],
		messageText: `Plugin '${error.plugin}': ${error.message}`,
		code: OptionDiagnosticCode.InvalidPlugin,
	};
}

/** The diagnostic of a code generation that failed, at the start of the file. */
function toFailureDiagnostic(messageText: string): TransformDiagnostic {
	return { messageText, start: 0, length: 0, code: failedGenerationCode };
}

/**
 * A snapshot of the text of a transform request. The request carries the whole text, so the change since an older
 * snapshot is what lies between their common prefix and suffix.
 */
function createSnapshot(text: string): SourceSnapshot {
	let last: [SourceSnapshot, ReturnType<SourceSnapshot['getChangeRange']>] | undefined;
	return {
		getText: (start, end) => text.slice(start, end),
		getLength: () => text.length,
		getChangeRange(oldSnapshot) {
			if (last?.[0] !== oldSnapshot) {
				last = [oldSnapshot, changeBetween(oldSnapshot.getText(0, oldSnapshot.getLength()), text)];
			}
			return last[1];
		},
	};
}

function changeBetween(oldText: string, newText: string) {
	const length = Math.min(oldText.length, newText.length);
	let start = 0;
	while (start < length && oldText.charCodeAt(start) === newText.charCodeAt(start)) {
		start++;
	}
	let suffix = 0;
	while (
		suffix < length - start
		&& oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)
	) {
		suffix++;
	}
	return {
		span: { start, length: oldText.length - start - suffix },
		newLength: newText.length - start - suffix,
	};
}
