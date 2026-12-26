import { createProxyLanguageService, decorateLanguageServiceHost, type SetupContext } from '@volar/typescript';
import { getMappingOffset } from '@volar/typescript/lib/node/transform';
import { forEachEmbeddedCode, getMapper, getMappings } from '@vue/language-core';
import { createAnalyzer } from 'laplacenoma';
import rulesVue from 'laplacenoma/rules/vue';
import type * as ts from 'typescript';

// The single-file host reads scripts through the context it was decorated with, which in turn
// reads them through that project's host. Reusing one service across projects would make tsserver
// attach every analyzed file to the first project, so keep one service per project.
const languageServices = new WeakMap<SetupContext, ReturnType<typeof createSingleFileLanguageService>>();

const analyzer = createAnalyzer({ rules: rulesVue });
const plugin: ts.server.PluginModuleFactory = ({ typescript: ts }) => {
	return {
		create(info) {
			if (info.session && !(info.session as any).handlers.has('_vue:getReactivityAnalysis')) {
				info.session.addProtocolHandler('_vue:getReactivityAnalysis', request => {
					const [fileName, position]: [string, number] = request.arguments;
					return {
						response: getReactivityAnalysis(ts, info.session!, fileName, position),
						responseRequired: true,
					};
				});
				info.session.addProtocolHandler('_vue:getInterpolationRanges', request => {
					const [fileName]: [string] = request.arguments;
					return {
						response: getInterpolationRanges(info.session!, fileName),
						responseRequired: true,
					};
				});
			}

			return info.languageService;
		},
	};
};

export = plugin;

function getReactivityAnalysis(
	ts: typeof import('typescript'),
	session: ts.server.Session,
	fileName: string,
	position: number,
) {
	const { project } = session['getFileAndProject']({
		file: fileName,
		projectFileName: undefined,
	}) as {
		file: ts.server.NormalizedPath;
		project: ts.server.Project;
	};

	const context: SetupContext | undefined = (project as any).__vue__;
	if (!context) {
		return;
	}

	const script = context.getScript(fileName);
	if (!script) {
		return;
	}

	let service = languageServices.get(context);
	if (!service) {
		languageServices.set(context, service = createSingleFileLanguageService(ts, context));
	}
	if (service.snapshot !== script.snapshot || service.fileName !== script.id) {
		service.snapshot = script.snapshot;
		service.fileName = script.id;
		service.version++;
	}

	const { languageService } = service;
	const sourceFile = languageService.getProgram()!.getSourceFile(script.id)!;
	const [serviceScript, targetScript] = context.getServiceScript(fileName);
	const map = serviceScript && getMapper(script, serviceScript.code);
	const leadingOffset = serviceScript ? getMappingOffset(serviceScript, targetScript) : 0;
	const toSourceRange = map
		? (pos: number, end: number) => {
			for (const [mappedStart, mappedEnd] of map.toSourceRange(pos - leadingOffset, end - leadingOffset, false)) {
				return { pos: mappedStart, end: mappedEnd };
			}
		}
		: (pos: number, end: number) => ({ pos, end });

	return analyzer.analyze(sourceFile, position, {
		typescript: ts,
		languageService,
		toSourceRange,
	});
}

function createSingleFileLanguageService(
	ts: typeof import('typescript'),
	{ getServiceScript }: SetupContext,
) {
	const state = {
		version: -1,
		fileName: '',
		snapshot: undefined as ts.IScriptSnapshot | undefined,
	};
	const languageServiceHost: ts.LanguageServiceHost = {
		getProjectVersion: () => state.version.toString(),
		getScriptVersion: () => state.version.toString(),
		getScriptFileNames: () => [state.fileName],
		getScriptSnapshot: fileName => fileName === state.fileName ? state.snapshot : undefined,
		getCompilationSettings: () => ({ allowJs: true, allowNonTsExtensions: true }),
		getCurrentDirectory: () => '',
		getDefaultLibFileName: () => '',
		readFile: () => undefined,
		fileExists: fileName => fileName === state.fileName,
	};
	decorateLanguageServiceHost(ts, [], fileName => getServiceScript(fileName)[1], languageServiceHost);
	const proxied = createProxyLanguageService(ts.createLanguageService(languageServiceHost));
	proxied.initialize(getServiceScript);
	return Object.assign(state, { languageService: proxied.proxy });
}

function getInterpolationRanges(
	session: ts.server.Session,
	fileName: string,
) {
	const { project } = session['getFileAndProject']({
		file: fileName,
		projectFileName: undefined,
	}) as {
		file: ts.server.NormalizedPath;
		project: ts.server.Project;
	};

	const context: SetupContext | undefined = (project as any).__vue__;
	if (!context) {
		return;
	}

	const sourceScript = context.getScript(fileName);
	if (!sourceScript?.generated) {
		return;
	}

	const ranges: [number, number][] = [];
	for (const code of forEachEmbeddedCode(sourceScript.generated.root)) {
		if (
			(
				code.id.startsWith('template_inline_ts_')
				&& code.text.startsWith('0 +')
				&& code.text.endsWith('+ 0;')
			)
			|| (code.id.startsWith('style_') && code.id.endsWith('_inline_ts'))
		) {
			for (const mapping of getMappings(code)) {
				for (let i = 0; i < mapping.sourceOffsets.length; i++) {
					ranges.push([
						mapping.sourceOffsets[i]!,
						mapping.sourceOffsets[i]! + mapping.lengths[i]!,
					]);
				}
			}
		}
	}
	return ranges;
}
