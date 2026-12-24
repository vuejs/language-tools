import type { SetupContext } from '@volar/typescript';
import { getMappingOffset, transformFileTextChanges } from '@volar/typescript/lib/node/transform';
import { createLanguageServicePlugin } from '@volar/typescript/lib/quickstart/createLanguageServicePlugin';
import * as core from '@vue/language-core';
import type * as ts from 'typescript';
import {
	postprocessLanguageService,
	preprocessLanguageService,
	resolveCompletionEntryDetails,
	resolveCompletionResult,
	type VueCompletionData,
} from './lib/common';
import { createLegacyLanguage } from './lib/language';
import type { Requests } from './lib/requests';
import { collectExtractProps } from './lib/requests/collectExtractProps';
import { getComponentDirectives } from './lib/requests/getComponentDirectives';
import { getComponentMeta } from './lib/requests/getComponentMeta';
import { getComponentNames } from './lib/requests/getComponentNames';
import { getComponentProps } from './lib/requests/getComponentProps';
import { getComponentSlots } from './lib/requests/getComponentSlots';
import { getElementAttrs } from './lib/requests/getElementAttrs';
import { getElementNames } from './lib/requests/getElementNames';
import { getImportPathForFile } from './lib/requests/getImportPathForFile';
import { isRefAtPosition } from './lib/requests/isRefAtPosition';
import { resolveModuleName } from './lib/requests/resolveModuleName';

const projectToOriginalLanguageService = new WeakMap<ts.server.Project, ts.LanguageService>();

export = createLanguageServicePlugin(
	(ts, info) => {
		projectToOriginalLanguageService.set(info.project, info.languageService);

		const vueOptions = getVueCompilerOptions();
		const languagePlugin = core.createVueLanguagePlugin(
			ts,
			info.languageServiceHost.getCompilationSettings(),
			vueOptions,
		);
		addVueCommands();

		let context: SetupContext | undefined;
		info.languageService = preprocessLanguageService(ts, info.languageService, () => context);

		return {
			languagePlugins: [languagePlugin],
			setup: setupContext => {
				context = setupContext;
				info.languageService = postprocessLanguageService(
					ts,
					context,
					info.languageService,
					vueOptions,
				);
				(info.project as any).__vue__ = { ...context, vueOptions, language: createLegacyLanguage(context) };
			},
		};

		function getVueCompilerOptions() {
			if (info.project.projectKind === ts.server.ProjectKind.Configured) {
				const tsconfig = info.project.getProjectName();
				return core.createParsedCommandLine(ts, ts.sys, tsconfig.replace(/\\/g, '/')).vueOptions;
			}
			else {
				return core.createParsedCommandLineByJson(ts, ts.sys, info.languageServiceHost.getCurrentDirectory(), {})
					.vueOptions;
			}
		}

		// https://github.com/JetBrains/intellij-plugins/blob/6435723ad88fa296b41144162ebe3b8513f4949b/Angular/src-js/angular-service/src/index.ts#L69
		function addVueCommands() {
			const projectService = info.project.projectService;
			projectService.logger.info('Vue: called handler processing ' + info.project.projectKind);

			if (!info.session) {
				projectService.logger.info('Vue: there is no session in info.');
				return;
			}
			const session = info.session;
			if (!(session.addProtocolHandler as Function | undefined)) {
				// addProtocolHandler was introduced in TS 4.4 or 4.5 in 2021, see https://github.com/microsoft/TypeScript/issues/43893
				projectService.logger.info('Vue: there is no addProtocolHandler method.');
				return;
			}
			// @ts-expect-error
			const handlers = session.handlers as Map<
				string,
				(request: ts.server.protocol.Request) => ts.server.HandlerResponse
			>;
			if (handlers.has('_vue:projectInfo')) {
				return;
			}

			session.addProtocolHandler('_vue:projectInfo', request => {
				return handlers.get('projectInfo')!(request);
			});
			session.addProtocolHandler('_vue:documentHighlights-full', request => {
				return handlers.get('documentHighlights-full')!(request);
			});
			session.addProtocolHandler('_vue:encodedSemanticClassifications-full', request => {
				return handlers.get('encodedSemanticClassifications-full')!(request);
			});
			session.addProtocolHandler('_vue:quickinfo', request => {
				return handlers.get('quickinfo')!(request);
			});
			session.addProtocolHandler(
				'_vue:collectExtractProps',
				request => {
					const [fileName, templateCodeRange]: Parameters<Requests['collectExtractProps']> = request.arguments;
					const { program, getServiceScript, virtualCode } = getProjectAndVirtualCode(fileName);
					return createResponse(
						collectExtractProps(
							ts,
							getServiceScript,
							program,
							virtualCode,
							templateCodeRange,
						),
					);
				},
			);
			session.addProtocolHandler('_vue:getImportPathForFile', request => {
				const [fileName, incomingFileName]: Parameters<Requests['getImportPathForFile']> = request.arguments;
				const { project, program } = getProject(fileName);
				return createResponse(
					getImportPathForFile(
						ts,
						project,
						program,
						fileName,
						incomingFileName,
						session['getPreferences'](fileName),
					),
				);
			});
			session.addProtocolHandler('_vue:getAutoImportSuggestions', request => {
				const [fileName, position]: Parameters<Requests['getAutoImportSuggestions']> = request.arguments;
				const { project, getScript, getServiceScript, vueOptions, sourceScript, virtualCode } =
					getProjectAndVirtualCode(fileName);
				const [serviceScript, targetScript] = getServiceScript(fileName);
				const leadingOffset = serviceScript ? getMappingOffset(serviceScript, targetScript) : 0;
				const tsLanguageService = projectToOriginalLanguageService.get(project);
				if (!tsLanguageService) {
					return createResponse(undefined);
				}
				for (const code of core.forEachEmbeddedCode(virtualCode)) {
					if (!code.id.startsWith('script_')) {
						continue;
					}
					const map = core.getMapper(sourceScript, code);
					for (const [tsPosition, mapping] of map.toGeneratedLocation(position)) {
						if (!(mapping.data as core.VueCodeInformation).__importCompletion) {
							continue;
						}
						const tsPosition2 = tsPosition + leadingOffset;
						const result = tsLanguageService.getCompletionsAtPosition(
							fileName,
							tsPosition2,
							session['getPreferences'](fileName),
							session['getFormatOptions'](fileName),
						);
						if (result) {
							resolveCompletionResult(
								ts,
								getScript,
								vueOptions,
								fileName,
								position,
								result,
							);
							result.entries = result.entries
								.filter(entry => {
									const data = entry.data as VueCompletionData;
									return data?.__vue__componentAutoImport || data?.__vue__autoImport;
								});
							for (const entry of result.entries) {
								const data = entry.data as VueCompletionData;
								if (!data) {
									continue;
								}
								data.__vue__autoImportSuggestions = {
									fileName,
									position: tsPosition + leadingOffset,
									entryName: data.__vue__componentAutoImport?.oldName ?? entry.name,
									source: entry.source,
								};
							}
						}
						return createResponse(result);
					}
					const result = tsLanguageService.getCompletionsAtPosition(
						fileName,
						0,
						session['getPreferences'](fileName),
						session['getFormatOptions'](fileName),
					);
					if (result) {
						resolveCompletionResult(
							ts,
							getScript,
							vueOptions,
							fileName,
							position,
							result,
						);
						result.entries = result.entries
							.filter(entry => {
								const data = entry.data as VueCompletionData;
								return data?.__vue__componentAutoImport || data?.__vue__autoImport;
							});
						for (const entry of result.entries) {
							const data = entry.data as VueCompletionData;
							if (!data) {
								continue;
							}
							data.__vue__autoImportSuggestions = {
								fileName,
								position: 0,
								entryName: data.__vue__componentAutoImport?.oldName ?? entry.name,
								source: entry.source,
							};
						}
						return createResponse(result);
					}
				}
				return createResponse(undefined);
			});
			session.addProtocolHandler('_vue:resolveAutoImportCompletionEntry', request => {
				const [data]: Parameters<Requests['resolveAutoImportCompletionEntry']> = request.arguments;
				if (!data?.__vue__autoImportSuggestions) {
					return createResponse(undefined);
				}
				const { fileName, position, entryName, source } = data.__vue__autoImportSuggestions;
				const { project, getScript, getServiceScript } = getProject(fileName);
				const tsLanguageService = projectToOriginalLanguageService.get(project);
				if (!tsLanguageService) {
					return createResponse(undefined);
				}
				const details = tsLanguageService.getCompletionEntryDetails(
					fileName,
					position,
					entryName,
					session['getFormatOptions'](fileName),
					source,
					session['getPreferences'](fileName),
					data,
				);
				if (details) {
					for (const codeAction of details.codeActions ?? []) {
						codeAction.changes = transformFileTextChanges(
							getServiceScript,
							codeAction.changes,
							false,
							core.isCompletionEnabled,
						);
					}
					resolveCompletionEntryDetails(getScript, details, data);
				}
				return createResponse(details);
			});
			session.addProtocolHandler('_vue:getComponentDirectives', request => {
				const [fileName]: Parameters<Requests['getComponentDirectives']> = request.arguments;
				const { program } = getProject(fileName);
				return createResponse(getComponentDirectives(ts, program, fileName));
			});
			session.addProtocolHandler('_vue:getComponentMeta', request => {
				const [fileName, tag]: Parameters<Requests['getComponentMeta']> = request.arguments;
				const { program, virtualCode, getScript } = getProjectAndVirtualCode(fileName);
				return createResponse(
					getComponentMeta(
						ts,
						program,
						getScript,
						program.getSourceFile(virtualCode.fileName)!,
						virtualCode,
						tag,
					),
				);
			});
			session.addProtocolHandler('_vue:getComponentNames', request => {
				const [fileName]: Parameters<Requests['getComponentNames']> = request.arguments;
				const { program, virtualCode } = getProjectAndVirtualCode(fileName);
				return createResponse(getComponentNames(ts, program, virtualCode));
			});
			session.addProtocolHandler('_vue:getComponentProps', request => {
				const [fileName, position]: Parameters<Requests['getComponentProps']> = request.arguments;
				const { project, program, getServiceScript, virtualCode } = getProjectAndVirtualCode(fileName);
				const tsLanguageService = projectToOriginalLanguageService.get(project);
				if (!tsLanguageService) {
					return createResponse(undefined);
				}
				return createResponse(
					getComponentProps(
						ts,
						tsLanguageService,
						program,
						getServiceScript,
						virtualCode,
						position,
					),
				);
			});
			session.addProtocolHandler('_vue:getComponentSlots', request => {
				const [fileName]: Parameters<Requests['getComponentSlots']> = request.arguments;
				const { program, virtualCode } = getProjectAndVirtualCode(fileName);
				return createResponse(getComponentSlots(ts, program, virtualCode));
			});
			session.addProtocolHandler('_vue:getElementAttrs', request => {
				const [fileName, ...args]: Parameters<Requests['getElementAttrs']> = request.arguments;
				const { program } = getProject(fileName);
				return createResponse(getElementAttrs(ts, program, fileName, ...args));
			});
			session.addProtocolHandler('_vue:getElementNames', request => {
				const [fileName]: Parameters<Requests['getElementNames']> = request.arguments;
				const { program } = getProject(fileName);
				return createResponse(getElementNames(ts, program, fileName));
			});
			session.addProtocolHandler('_vue:isRefAtPosition', request => {
				const [fileName, position]: Parameters<Requests['isRefAtPosition']> = request.arguments;
				const { program, getServiceScript, virtualCode } = getProjectAndVirtualCode(fileName);
				return createResponse(
					isRefAtPosition(
						ts,
						getServiceScript,
						program,
						virtualCode,
						position,
					),
				);
			});
			session.addProtocolHandler('_vue:resolveModuleName', request => {
				const [fileName, ...args]: Parameters<Requests['resolveModuleName']> = request.arguments;
				const { project } = getProject(fileName);
				return createResponse(resolveModuleName(ts, project, fileName, ...args));
			});

			projectService.logger.info('Vue specific commands are successfully added.');

			function createResponse(res: any): ts.server.HandlerResponse {
				return {
					response: res,
					responseRequired: true,
				};
			}

			function getProjectAndVirtualCode(fileName: string) {
				const project = getProject(fileName);
				const sourceScript = project.getScript(fileName);
				if (!sourceScript) {
					throw new Error('No source script found for file: ' + fileName);
				}
				const virtualCode = sourceScript.generated?.root;
				if (!(virtualCode instanceof core.VueVirtualCode)) {
					throw new Error('No virtual code found for file: ' + fileName);
				}
				return {
					...project,
					sourceScript,
					virtualCode,
				};
			}

			function getProject(fileName: string) {
				const { project } = session['getFileAndProject']({
					file: fileName,
					projectFileName: undefined,
				}) as {
					file: ts.server.NormalizedPath;
					project: ts.server.Project;
				};
				if (!('__vue__' in project)) {
					throw new Error('No vue project info for project: ' + project.getProjectName());
				}
				return {
					project,
					program: project.getLanguageService().getProgram()!,
					...(project as any).__vue__ as SetupContext & { vueOptions: core.VueCompilerOptions },
				};
			}
		}
	},
);
