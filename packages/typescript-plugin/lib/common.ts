import {
	toGeneratedOffset,
	toGeneratedRange,
	toSourceOffsets,
	toSourceRanges,
} from '@volar/typescript/lib/node/transform';
import { getServiceScript } from '@volar/typescript/lib/node/utils';
import {
	isInTemplate,
	type Language,
	names,
	tsCodegen,
	type VueCodeInformation,
	type VueCompilerOptions,
	VueVirtualCode,
} from '@vue/language-core';
import { camelize, capitalize, isGloballyAllowed } from '@vue/shared';
import type * as ts from 'typescript';
import { forEachTouchingNode, getTemplateBindingRead } from './requests/utils';

const windowsPathRE = /\\/g;

export function preprocessLanguageService(
	ts: typeof import('typescript'),
	languageService: ts.LanguageService,
	getLanguage: () => Language<any> | undefined,
) {
	const proxyCache = new Map<string | symbol, Function | undefined>();
	const getProxyMethod = (target: ts.LanguageService, p: string | symbol) => {
		switch (p) {
			case 'getQuickInfoAtPosition':
				return getQuickInfoAtPosition(target[p]);
			case 'getCompletionsAtPosition':
				return getCompletionsAtPosition(target[p]);
			case 'getCompletionEntryDetails':
				return getCompletionEntryDetails(target[p]);
			case 'getSuggestionDiagnostics':
				return getSuggestionDiagnostics(target[p]);
			case 'getCodeFixesAtPosition':
				return getCodeFixesAtPosition(target[p]);
			case 'findRenameLocations':
				return findRenameLocations(target[p]);
		}
	};

	return new Proxy(languageService, {
		get(target, p, receiver) {
			if (!proxyCache.has(p)) {
				proxyCache.set(p, getProxyMethod(target, p));
			}
			const proxyMethod = proxyCache.get(p);
			if (proxyMethod) {
				return proxyMethod;
			}
			return Reflect.get(target, p, receiver);
		},
	});

	function getQuickInfoAtPosition(
		getQuickInfoAtPosition: ts.LanguageService['getQuickInfoAtPosition'],
	): ts.LanguageService['getQuickInfoAtPosition'] {
		return (fileName, position, ...rests) => {
			const result = getQuickInfoAtPosition(fileName, position, ...rests);
			if (!result) {
				return result;
			}
			const language = getLanguage();
			if (!language) {
				return result;
			}
			const [serviceScript, targetScript, sourceScript] = getServiceScript(language, fileName);
			if (!serviceScript || !(sourceScript?.generated?.root instanceof VueVirtualCode)) {
				return result;
			}
			const { ir } = sourceScript.generated.root;
			const codegen = tsCodegen.get(ir);
			const leadingOffset = sourceScript.snapshot.getLength();
			const sourceRanges = [
				...toSourceRanges(
					sourceScript,
					language,
					serviceScript,
					targetScript,
					result.textSpan.start,
					result.textSpan.start + result.textSpan.length,
					true,
					() => true,
				),
			];
			if (
				codegen
				&& sourceRanges.some(([, start]) => isInTemplate(ir, start))
			) {
				unwrapTemplateBindingQuickInfo(fileName, result, codegen.getUsedSetupBindings());
			}
			if (result.tags?.length) {
				return result;
			}
			for (const sourceRange of sourceRanges) {
				const generateRange2 = toGeneratedRange(
					language,
					serviceScript,
					targetScript,
					sourceScript,
					sourceRange[1],
					sourceRange[2],
					(data: VueCodeInformation) => !!data.__importCompletion,
				);
				if (generateRange2 !== undefined) {
					const variableName = serviceScript.code.snapshot.getText(
						generateRange2[0] - leadingOffset,
						generateRange2[1] - leadingOffset,
					);
					if (codegen?.getUsedSetupBindings().has(variableName)) {
						const extraInfo = getQuickInfoAtPosition(fileName, generateRange2[0], ...rests);
						result.tags = extraInfo?.tags;
					}
				}
			}
			return result;
		};
	}

	// Template reads of setup bindings compile to `__VLS_unwrap(foo, ...)[0]` or `foo.value`,
	// so the mapped identifier alone still carries the wrapped `Ref` type.
	function unwrapTemplateBindingQuickInfo(fileName: string, quickInfo: ts.QuickInfo, bindings: Set<string>) {
		const program = languageService.getProgram();
		const sourceFile = program?.getSourceFile(fileName);
		if (!program || !sourceFile) {
			return;
		}
		let id: ts.Identifier | undefined;
		for (const node of forEachTouchingNode(ts, sourceFile, quickInfo.textSpan.start)) {
			if (ts.isIdentifier(node)) {
				id = node;
				break;
			}
		}
		if (!id || !bindings.has(id.text)) {
			return;
		}
		const parent = getTemplateBindingRead(ts, id);
		if (!parent) {
			return;
		}
		const checker = program.getTypeChecker();
		const type = checker.getTypeAtLocation(parent);
		if (type === checker.getTypeAtLocation(id)) {
			return;
		}
		quickInfo.kind = ts.ScriptElementKind.memberVariableElement;
		quickInfo.kindModifiers = '';
		quickInfo.displayParts = [
			{ text: '(', kind: 'punctuation' },
			{ text: 'property', kind: 'text' },
			{ text: ')', kind: 'punctuation' },
			{ text: ' ', kind: 'space' },
			{ text: id.text, kind: 'propertyName' },
			{ text: ':', kind: 'punctuation' },
			{ text: ' ', kind: 'space' },
			{ text: checker.typeToString(type, id), kind: 'text' },
		];
	}

	function getCompletionsAtPosition(
		getCompletionsAtPosition: ts.LanguageService['getCompletionsAtPosition'],
	): ts.LanguageService['getCompletionsAtPosition'] {
		return (fileName, position, preferences, ...rests) => {
			const result = getCompletionsAtPosition(fileName, position, preferences, ...rests);
			if (!result) {
				return result;
			}
			const places = getOtherCompletionPlaces(fileName, position);
			if (!places) {
				return result;
			}
			// an object key, a type or a member takes no name of the template
			if (places.instance !== undefined && result.entries.some(entry => entry.name === names.ctx)) {
				const isGlobal = createIsGlobal(ts);
				addEntries(getCompletionsAtPosition(fileName, places.instance, preferences, ...rests), isGlobal);
			}
			if (places.innerScope !== undefined) {
				addEntries(
					getCompletionsAtPosition(
						fileName,
						places.innerScope,
						{ ...preferences, includeCompletionsForModuleExports: false },
						...rests,
					),
				);
			}
			// the inner scope has all of these names but the auto imports, which are those that the typed text matches
			if (
				places.scope !== undefined
				&& (places.innerScope === undefined || preferences?.includeCompletionsForModuleExports)
			) {
				addEntries(getCompletionsAtPosition(fileName, places.scope, preferences, ...rests));
			}
			return result;

			function addEntries(
				completion: ts.CompletionInfo | undefined,
				givesWay: (entry: ts.CompletionEntry) => boolean = () => false,
			) {
				const nameToIndex = new Map(result!.entries.map((entry, index) => [entry.name, index]));
				for (const entry of completion?.entries ?? []) {
					// a name that is no identifier replaces the `.` before it
					if (entry.kind === 'warning' || entry.replacementSpan) {
						continue;
					}
					const index = nameToIndex.get(entry.name);
					if (index === undefined) {
						result!.entries.push(entry);
					}
					else if (result!.entries[index]!.kind === 'warning' || givesWay(result!.entries[index]!)) {
						result!.entries[index] = entry;
					}
				}
			}
		};
	}

	function getCompletionEntryDetails(
		getCompletionEntryDetails: ts.LanguageService['getCompletionEntryDetails'],
	): ts.LanguageService['getCompletionEntryDetails'] {
		return (fileName, position, ...rests) => {
			const details = getCompletionEntryDetails(fileName, position, ...rests);
			const isAmbient = details?.kind !== 'alias' && details?.kindModifiers.split(',').includes('declare');
			if (details && !isAmbient) {
				return details;
			}
			const places = getOtherCompletionPlaces(fileName, position);
			if (details) {
				// a member of the instance goes before a global of its name
				return getDetails(places?.instance) ?? details;
			}
			return getDetails(places?.instance) ?? getDetails(places?.innerScope) ?? getDetails(places?.scope);

			function getDetails(place: number | undefined) {
				return place !== undefined ? getCompletionEntryDetails(fileName, place, ...rests) : undefined;
			}
		};
	}

	/**
	 * The names that a template expression can start with are those of the scope and the members of the instance. The
	 * generated code has them in two places, as it writes `foo` as `__VLS_ctx.foo` when no scope has the name, and
	 * a completion at `position` lists those of one place. Gives the places that list the others.
	 */
	function getOtherCompletionPlaces(fileName: string, position: number) {
		const language = getLanguage();
		if (!language) {
			return;
		}
		const [serviceScript, targetScript, sourceScript] = getServiceScript(language, fileName);
		if (!serviceScript || !(sourceScript?.generated?.root instanceof VueVirtualCode)) {
			return;
		}
		const sourceFile = languageService.getProgram()?.getSourceFile(fileName);
		if (!sourceFile) {
			return;
		}

		let inTemplate = false;
		let innermostScope: ts.Node | undefined;
		let instanceRead: ts.PropertyAccessExpression | undefined;
		for (const node of forEachTouchingNode(ts, sourceFile, position)) {
			if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === names.template) {
				inTemplate = true;
			}
			else if (isScope(node)) {
				innermostScope = node;
			}
			else if (
				ts.isPropertyAccessExpression(node)
				&& ts.isIdentifier(node.expression)
				&& node.expression.text === names.ctx
				&& position > node.expression.end
			) {
				instanceRead = node;
			}
		}

		let scope: number | undefined;
		for (
			const [, sourceOffset] of toSourceOffsets(sourceScript, language, serviceScript, targetScript, position, () => true)
		) {
			scope ??= toGeneratedOffset(
				language,
				serviceScript,
				targetScript,
				sourceScript,
				sourceOffset,
				(data: VueCodeInformation) => !!data.__importCompletion,
			);
		}

		if (instanceRead) {
			// a function in the expression has names that the place after the expression has not
			const isInner = scope !== undefined && innermostScope
				&& (scope < innermostScope.pos || scope > innermostScope.end);
			return { scope, innerScope: isInner ? instanceRead.getStart(sourceFile) : undefined };
		}
		const instance = inTemplate
			? serviceScript.code.mappings.find(({ data }) => (data as VueCodeInformation).__instanceCompletion)
			: undefined;
		return {
			scope,
			instance: instance && instance.generatedOffsets[0]! + sourceScript.snapshot.getLength(),
		};
	}

	function isScope(node: ts.Node) {
		return ts.isFunctionLike(node)
			|| ts.isBlock(node)
			|| ts.isCaseBlock(node)
			|| ts.isForStatement(node)
			|| ts.isForInStatement(node)
			|| ts.isForOfStatement(node)
			|| ts.isCatchClause(node);
	}

	function getSuggestionDiagnostics(
		getSuggestionDiagnostics: ts.LanguageService['getSuggestionDiagnostics'],
	): ts.LanguageService['getSuggestionDiagnostics'] {
		return (fileName, ...rests) => {
			const result = getSuggestionDiagnostics(fileName, ...rests);
			const language = getLanguage();
			if (!language) {
				return result;
			}
			const [serviceScript, targetScript, sourceScript] = getServiceScript(language, fileName);
			if (!serviceScript || !(sourceScript?.generated?.root instanceof VueVirtualCode)) {
				return result;
			}
			const codegen = tsCodegen.get(sourceScript.generated.root.ir);
			const leadingOffset = sourceScript.snapshot.getLength();
			for (const diagnostic of result) {
				for (
					const sourceRange of toSourceRanges(
						sourceScript,
						language,
						serviceScript,
						targetScript,
						diagnostic.start,
						diagnostic.start + diagnostic.length,
						true,
						(data: VueCodeInformation) => !!data.__importCompletion,
					)
				) {
					const generateRange2 = toGeneratedRange(
						language,
						serviceScript,
						targetScript,
						sourceScript,
						sourceRange[1],
						sourceRange[2],
						(data: VueCodeInformation) => !data.__importCompletion,
					);
					if (generateRange2 !== undefined) {
						const variableName = serviceScript.code.snapshot.getText(
							generateRange2[0] - leadingOffset,
							generateRange2[1] - leadingOffset,
						);
						if (codegen?.getUsedSetupBindings().has(variableName)) {
							diagnostic.start = generateRange2[0];
							diagnostic.length = generateRange2[1] - generateRange2[0];
							break;
						}
					}
				}
			}
			return result;
		};
	}

	function getCodeFixesAtPosition(
		getCodeFixesAtPosition: ts.LanguageService['getCodeFixesAtPosition'],
	): ts.LanguageService['getCodeFixesAtPosition'] {
		return (fileName, start, end, errorCodes, ...rests) => {
			let result = getCodeFixesAtPosition(fileName, start, end, errorCodes, ...rests);
			// Property 'xxx' does not exist on type 'yyy'.ts(2339)
			if (!errorCodes.includes(2339)) {
				return result;
			}
			const language = getLanguage();
			if (!language) {
				return result;
			}
			const [serviceScript, targetScript, sourceScript] = getServiceScript(language, fileName);
			if (!serviceScript || !(sourceScript?.generated?.root instanceof VueVirtualCode)) {
				return result;
			}
			for (
				const sourceRange of toSourceRanges(
					sourceScript,
					language,
					serviceScript,
					targetScript,
					start,
					end,
					true,
					() => true,
				)
			) {
				const generateRange2 = toGeneratedRange(
					language,
					serviceScript,
					targetScript,
					sourceScript,
					sourceRange[1],
					sourceRange[2],
					(data: VueCodeInformation) => !!data.__importCompletion,
				);
				if (generateRange2 !== undefined) {
					let importFixes = getCodeFixesAtPosition(
						fileName,
						generateRange2[0],
						generateRange2[1],
						[2304], // Cannot find name 'xxx'.ts(2304)
						...rests,
					);
					importFixes = importFixes.filter(fix => fix.fixName === 'import');
					result = result.concat(importFixes);
				}
			}
			return result;
		};
	}

	function findRenameLocations(
		findRenameLocations: ts.LanguageService['findRenameLocations'],
	): ts.LanguageService['findRenameLocations'] {
		return (fileName, position, ...rests) => {
			// @ts-expect-error
			const result = findRenameLocations(fileName, position, ...rests);
			if (!result?.length) {
				return result;
			}

			const language = getLanguage();
			if (!language) {
				return result;
			}

			const isShorthand = (data: VueCodeInformation) => !!data.__shorthandExpression;

			// { foo: __VLS_ctx.foo }
			//   ^^^            ^^^
			// if the rename is triggered directly on the shorthand,
			// skip the entire request on the generated property name
			const request = getVueScript(language, fileName);
			if (request) {
				const { map, leadingOffset } = request;
				if ([...map.toSourceLocation(position - leadingOffset, isShorthand)].length === 0) {
					for (const [offset] of map.toSourceLocation(position - leadingOffset, () => true)) {
						for (const _ of map.toGeneratedLocation(offset, isShorthand)) {
							return;
						}
					}
				}
			}

			const preferAlias = typeof rests[2] === 'boolean'
				? rests[2]
				: rests[2]?.providePrefixAndSuffixTextForRename ?? true;
			if (!preferAlias) {
				return result;
			}

			// each location is read with the map of its own file, which is not the requesting one
			// when a prop is renamed from where it is declared
			return result.map(location => {
				const script = getVueScript(language, location.fileName);
				if (!script) {
					return location;
				}
				const { map, leadingOffset, snapshot } = script;
				const generatedLeft = location.textSpan.start - leadingOffset;
				const generatedRight = location.textSpan.start + location.textSpan.length - leadingOffset;

				// { foo: __VLS_ctx.foo }
				//                  ^^^
				for (const [start, end, { data }] of map.toSourceRange(generatedLeft, generatedRight, true, isShorthand)) {
					return {
						...location,
						...getPrefixAndSuffixForShorthandRename(
							(data as VueCodeInformation).__shorthandExpression!,
							'right',
							snapshot.getText(start, end),
						),
					};
				}

				// { foo: __VLS_ctx.foo }
				//   ^^^
				for (const [start, end] of map.toSourceRange(generatedLeft, generatedRight, true, () => true)) {
					for (const [, , { data }] of map.toGeneratedRange(start, end, true, isShorthand)) {
						return {
							...location,
							...getPrefixAndSuffixForShorthandRename(
								(data as VueCodeInformation).__shorthandExpression!,
								'left',
								snapshot.getText(start, end),
							),
						};
					}
				}
				return location;
			});
		};
	}
}

function getVueScript(language: Language<any>, fileName: string) {
	const [serviceScript, , sourceScript] = getServiceScript(language, fileName);
	if (!serviceScript || !(sourceScript?.generated?.root instanceof VueVirtualCode)) {
		return;
	}
	return {
		map: language.maps.get(serviceScript.code, sourceScript),
		leadingOffset: sourceScript.snapshot.getLength(),
		snapshot: sourceScript.snapshot,
	};
}

function getPrefixAndSuffixForShorthandRename(
	type: 'html' | 'js',
	target: 'left' | 'right',
	originalText: string,
): Pick<ts.RenameLocation, 'prefixText' | 'suffixText'> {
	if (type === 'html') {
		if (target === 'left') {
			return {
				suffixText: `="${camelize(originalText)}"`,
			};
		}
		else {
			return {
				prefixText: `${originalText}="`,
				suffixText: `"`,
			};
		}
	}
	else {
		if (target === 'left') {
			return {
				suffixText: `: ${originalText}`,
			};
		}
		else {
			return {
				prefixText: `${originalText}: `,
			};
		}
	}
}

export function postprocessLanguageService<T>(
	ts: typeof import('typescript'),
	language: Language<T>,
	languageService: ts.LanguageService,
	vueOptions: VueCompilerOptions,
	asScriptId: (fileName: string) => T,
) {
	const proxyCache = new Map<string | symbol, Function | undefined>();
	const getProxyMethod = (target: ts.LanguageService, p: string | symbol) => {
		switch (p) {
			case 'findReferences':
				return findReferences(target[p]);
			case 'getCompletionsAtPosition':
				return getCompletionsAtPosition(target[p]);
			case 'getCompletionEntryDetails':
				return getCompletionEntryDetails(target[p]);
			case 'getCodeFixesAtPosition':
				return getCodeFixesAtPosition(target[p]);
			case 'getDefinitionAndBoundSpan':
				return getDefinitionAndBoundSpan(target[p]);
		}
	};

	return new Proxy(languageService, {
		get(target, p, receiver) {
			if (!proxyCache.has(p)) {
				proxyCache.set(p, getProxyMethod(target, p));
			}
			const proxyMethod = proxyCache.get(p);
			if (proxyMethod) {
				return proxyMethod;
			}
			return Reflect.get(target, p, receiver);
		},
	});

	function findReferences(
		findReferences: ts.LanguageService['findReferences'],
	): ts.LanguageService['findReferences'] {
		return (fileName, ...rest) => {
			const result = findReferences(fileName, ...rest);
			if (!result) {
				return result;
			}
			// #5719
			for (const { references } of result) {
				for (const reference of references) {
					const sourceScript = language.scripts.get(asScriptId(reference.fileName));
					const root = sourceScript?.generated?.root;
					if (!sourceScript || !(root instanceof VueVirtualCode)) {
						continue;
					}
					const styles = root.ir.styles;
					if (!styles.length) {
						continue;
					}
					const isInStyle = styles.some(style =>
						reference.textSpan.start >= style.startTagEnd
						&& reference.textSpan.start + reference.textSpan.length <= style.endTagStart
					);
					if (!isInStyle) {
						continue;
					}
					const leadingChar = sourceScript.snapshot.getText(reference.textSpan.start - 1, reference.textSpan.start);
					if (leadingChar === '.') {
						reference.textSpan.start--;
						reference.textSpan.length++;
					}
				}
			}
			return result;
		};
	}

	function getCompletionsAtPosition(
		getCompletionsAtPosition: ts.LanguageService['getCompletionsAtPosition'],
	): ts.LanguageService['getCompletionsAtPosition'] {
		return (filePath, position, ...rests) => {
			const fileName = filePath.replace(windowsPathRE, '/');
			const result = getCompletionsAtPosition(fileName, position, ...rests);
			if (result) {
				resolveCompletionResult(
					ts,
					language,
					asScriptId,
					vueOptions,
					fileName,
					position,
					result,
				);
			}
			return result;
		};
	}

	function getCompletionEntryDetails(
		getCompletionEntryDetails: ts.LanguageService['getCompletionEntryDetails'],
	): ts.LanguageService['getCompletionEntryDetails'] {
		return (...args) => {
			const details = getCompletionEntryDetails(...args);
			if (details) {
				resolveCompletionEntryDetails(language, details, args[6]);
			}
			return details;
		};
	}

	function getCodeFixesAtPosition(
		getCodeFixesAtPosition: ts.LanguageService['getCodeFixesAtPosition'],
	): ts.LanguageService['getCodeFixesAtPosition'] {
		return (...args) => {
			let result = getCodeFixesAtPosition(...args);
			// filter __VLS_
			result = result.filter(entry => !entry.description.includes('__VLS_'));
			return result;
		};
	}

	function getDefinitionAndBoundSpan(
		getDefinitionAndBoundSpan: ts.LanguageService['getDefinitionAndBoundSpan'],
	): ts.LanguageService['getDefinitionAndBoundSpan'] {
		return (fileName, position, ...rests) => {
			const result = getDefinitionAndBoundSpan(fileName, position, ...rests);
			if (!result?.definitions?.length) {
				return result;
			}

			const program = languageService.getProgram()!;
			const sourceScript = language.scripts.get(asScriptId(fileName));
			const root = sourceScript?.generated?.root;
			if (!(root instanceof VueVirtualCode)) {
				return result;
			}

			if (!isInTemplate(root.ir, position)) {
				return result;
			}

			const definitions = new Set<ts.DefinitionInfo>(result.definitions);

			// #5275
			if (result.definitions.length >= 2) {
				for (const definition of result.definitions) {
					if (
						root.ir.content[definition.textSpan.start - 1] === '@'
						|| root.ir.content.slice(definition.textSpan.start - 5, definition.textSpan.start) === 'v-on:'
					) {
						definitions.delete(definition);
					}
				}
			}

			for (const definition of result.definitions) {
				if (vueOptions.extensions.some(ext => definition.fileName.endsWith(ext))) {
					continue;
				}

				const sourceFile = program.getSourceFile(definition.fileName);
				if (!sourceFile) {
					continue;
				}

				const node = visit(sourceFile, definition);
				if (!node) {
					continue;
				}

				const position = node.getStart(sourceFile);
				const res = getDefinitionAndBoundSpan(definition.fileName, position);
				if (res?.definitions?.length) {
					definitions.delete(definition);
					for (const definition of res.definitions) {
						definitions.add(definition);
					}
				}
			}

			return {
				definitions: [...definitions],
				textSpan: result.textSpan,
			};

			function visit(
				sourceFile: ts.SourceFile,
				definition: ts.DefinitionInfo,
			) {
				for (const node of forEachTouchingNode(ts, sourceFile, definition.textSpan.start)) {
					if (
						ts.isPropertySignature(node) && node.type
						|| ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.type
					) {
						if (
							definition.textSpan.start + definition.textSpan.length > node.name.end
							|| definition.textSpan.start < node.name.getStart(sourceFile)
						) {
							continue;
						}

						let type = node.type;
						while (ts.isTypeReferenceNode(type) && type.typeArguments?.length) {
							type = type.typeArguments[0]!;
						}

						if (ts.isIndexedAccessTypeNode(type)) {
							return type.indexType;
						}
						else if (ts.isImportTypeNode(type)) {
							return type.qualifier ?? type.argument;
						}
					}
				}
			}
		};
	}
}

export function resolveCompletionResult<T>(
	ts: typeof import('typescript'),
	language: Language<T>,
	asScriptId: (fileName: string) => T,
	vueOptions: VueCompilerOptions,
	fileName: string,
	position: number,
	result: ts.CompletionInfo,
) {
	// filter __VLS_
	result.entries = result.entries.filter(
		entry =>
			!entry.name.includes('__VLS_')
			&& !entry.labelDetails?.description?.includes('__VLS_'),
	);

	// filter global variables in template and styles
	const sourceScript = language.scripts.get(asScriptId(fileName));
	const root = sourceScript?.generated?.root;
	if (root instanceof VueVirtualCode) {
		if (
			isInTemplate(root.ir, position)
			|| root.ir.styles.some(style => position >= style.startTagEnd && position <= style.endTagStart)
		) {
			const isGlobal = createIsGlobal(ts);

			result.entries = result.entries.filter(entry =>
				!(entry.kind === 'const' && entry.name in vueOptions.macros)
				&& (!isGlobal(entry) || isGloballyAllowed(entry.name))
			);
		}
	}

	// modify label
	for (const item of result.entries) {
		if (item.source) {
			const data = item.data as VueCompletionData;
			const oldName = item.name;
			for (const vueExt of vueOptions.extensions) {
				const suffix = capitalize(vueExt.slice(1)); // .vue -> Vue
				// TypeScript names a default import after the file: `fooVue` for `foo.vue`, or `foo` since TypeScript 7.1
				if (
					item.source.endsWith(vueExt)
					&& (item.name.endsWith(suffix) || isNamedAfterFile(item.name, item.source, vueExt))
				) {
					item.name = capitalize(item.name.endsWith(suffix) ? item.name.slice(0, -suffix.length) : item.name);
					if (item.insertText) {
						// #2286, #6283: import statement completions carry the whole statement,
						// so the name TypeScript derived from the file name has to be swapped out
						item.insertText = item.insertText.replace(oldName, item.name);
					}
					if (data) {
						data.__vue__componentAutoImport = {
							oldName,
							newName: item.name,
						};
					}
					break;
				}
			}
			if (data) {
				data.__vue__autoImport = {
					fileName,
				};
			}
		}
	}
}

/** Tells the entries of global variables. */
function createIsGlobal(ts: typeof import('typescript')) {
	const kinds = new Set<string>(['var', 'function', 'module', 'const']);
	const globalsOrKeywords = (ts as any).Completions.SortText.GlobalsOrKeywords;
	const sortTexts = new Set([
		globalsOrKeywords,
		'z' + globalsOrKeywords,
		globalsOrKeywords + '1',
	]);
	return (entry: ts.CompletionEntry) => kinds.has(entry.kind) && sortTexts.has(entry.sortText);
}

function isNamedAfterFile(name: string, source: string, ext: string) {
	const base = source.slice(source.lastIndexOf('/') + 1, -ext.length);
	return name.toLowerCase() === base.replace(/[^\p{ID_Continue}$]/gu, '').toLowerCase();
}

export type VueCompletionData =
	| ts.CompletionEntryData & {
		__vue__componentAutoImport?: {
			oldName: string;
			newName: string;
		};
		__vue__autoImport?: {
			fileName: string;
		};
		__vue__autoImportSuggestions?: {
			fileName: string;
			position: number;
			entryName: string;
			source: string | undefined;
		};
	}
	| undefined;

export function resolveCompletionEntryDetails(
	language: Language<any>,
	details: ts.CompletionEntryDetails,
	data: VueCompletionData,
) {
	// modify import statement
	if (data?.__vue__componentAutoImport) {
		const { oldName, newName } = data.__vue__componentAutoImport;
		for (const codeAction of details?.codeActions ?? []) {
			for (const change of codeAction.changes) {
				for (const textChange of change.textChanges) {
					textChange.newText = textChange.newText.replace(
						'import ' + oldName + ' from ',
						'import ' + newName + ' from ',
					);
				}
			}
		}
	}
	// #5874
	if (data?.__vue__autoImportSuggestions) {
		for (const codeAction of details?.codeActions ?? []) {
			for (const change of codeAction.changes) {
				for (const textChange of change.textChanges) {
					if (data.__vue__componentAutoImport) {
						const { oldName, newName } = data.__vue__componentAutoImport;
						textChange.newText = textChange.newText.replace(
							'import type ' + oldName + ' from ',
							'import ' + newName + ' from ',
						);
					}
					const { entryName } = data.__vue__autoImportSuggestions;
					textChange.newText = textChange.newText.replace(
						'import type { ' + entryName + ' } from ',
						'import { ' + entryName + ' } from ',
					);
				}
			}
		}
	}
	if (data?.__vue__autoImport) {
		const { fileName } = data.__vue__autoImport;
		const sourceScript = language.scripts.get(fileName);
		if (sourceScript?.generated?.root instanceof VueVirtualCode) {
			const { vueSfc } = sourceScript.generated.root;
			if (!vueSfc?.descriptor.script && !vueSfc?.descriptor.scriptSetup) {
				for (const codeAction of details?.codeActions ?? []) {
					for (const change of codeAction.changes) {
						for (const textChange of change.textChanges) {
							textChange.newText = `<script setup lang="ts">${textChange.newText}</script>\n\n`;
							break;
						}
						break;
					}
					break;
				}
			}
		}
	}
}
