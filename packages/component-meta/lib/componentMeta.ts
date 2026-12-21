import * as core from '@vue/language-core';
import { parseVueCompilerOptions } from '@vue/language-core/lib/parsers/vueCompilerOptions';
import { posix as path } from 'path-browserify';
import type * as ts from 'typescript';
import {
	inferComponentEmit,
	inferComponentExposed,
	inferComponentProps,
	inferComponentSlots,
	inferComponentType,
} from './helpers';
import { createSchemaResolvers } from './schemaResolvers';
import { getDefaultsFromScriptSetup } from './scriptSetup';
import type { ComponentMeta, MetaCheckerSchemaOptions, PropertyMeta } from './types';

const vnodeEventRE = /^onVnode[A-Z]/;
const validLangs = new Set(['js', 'jsx', 'ts', 'tsx']);
const publicInstanceInterfaces = new Set([
	'ComponentPublicInstance',
	// global properties, augmented by plugins such as vue-router and vue-i18n
	'ComponentCustomProperties',
]);

export function getComponentMeta(
	ts: typeof import('typescript'),
	typeChecker: ts.TypeChecker,
	printer: ts.Printer,
	language: core.Language,
	getSourceScript: (fileName: string) => core.SourceScript | undefined,
	componentNode: ts.Node,
	componentType: ts.Type,
	options: MetaCheckerSchemaOptions,
	deprecatedOptions: { noDeclarations: boolean; rawType: boolean } = { noDeclarations: true, rawType: false },
): ComponentMeta {
	const componentSymbol = typeChecker.getSymbolAtLocation(componentNode);

	let componentFile = componentNode.getSourceFile();

	if (componentSymbol) {
		const symbol = componentSymbol.flags & ts.SymbolFlags.Alias
			? typeChecker.getAliasedSymbol(componentSymbol)
			: componentType.symbol;
		const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];

		if (declaration) {
			componentFile = declaration.getSourceFile();
			componentNode = declaration;
		}
	}

	const sourceScript = componentFile ? getSourceScript(componentFile.fileName) : undefined;
	const virtualCode = sourceScript?.generated?.root;
	const isVue = virtualCode && 'ir' in virtualCode;
	const isSfcDefault = isVue && (isDefaultExport(ts, componentNode) || isGeneratedExportDeclaration(ts, componentNode));
	let name: { value: string | undefined } | undefined;
	// Only plain Vue files can be parsed as SFCs when another checker has updated the shared virtual code.
	if (
		sourceScript && isSfcDefault && (sourceScript.snapshot === virtualCode.snapshot || virtualCode.languageId === 'vue')
	) {
		// The SFC's IR changes in place on updateFile, even if the caller hasn't read the name yet.
		name = { value: getSfcName(ts, sourceScript, virtualCode as core.VueVirtualCode) };
	}

	let docs: ReturnType<typeof getDocs> | undefined;
	let type: ReturnType<typeof getType> | undefined;
	let props: ReturnType<typeof getProps> | undefined;
	let events: ReturnType<typeof getEvents> | undefined;
	let slots: ReturnType<typeof getSlots> | undefined;
	let exposed: ReturnType<typeof getExposed> | undefined;

	const meta = {
		get name() {
			return (name ??= { value: getName() }).value;
		},
		get description() {
			return (docs ??= getDocs()).description;
		},
		get tags() {
			return (docs ??= getDocs()).tags;
		},
		get type() {
			return type ?? (type = getType());
		},
		get props() {
			return props ?? (props = getProps());
		},
		get events() {
			return events ?? (events = getEvents());
		},
		get slots() {
			return slots ?? (slots = getSlots());
		},
		get exposed() {
			return exposed ?? (exposed = getExposed());
		},
	};

	return meta;

	function getType() {
		return inferComponentType(componentType) ?? 0;
	}

	function getProps() {
		const propsType = inferComponentProps(typeChecker, componentType);
		if (!propsType) {
			return [];
		}
		let result: PropertyMeta[] = [];

		const properties = propsType.getProperties();
		const eventProps = new Set(
			meta.events.map(event => `on${event.name.charAt(0).toUpperCase()}${event.name.slice(1)}`),
		);

		result = properties
			.map(prop => {
				const {
					resolveNestedProperties,
				} = createSchemaResolvers(ts, typeChecker, printer, language, getSourceScript, options, deprecatedOptions);

				return resolveNestedProperties(prop);
			})
			.filter((prop): prop is PropertyMeta => !!prop && !eventProps.has(prop.name));

		const defaults = getDefaultsFromScriptSetup(ts, printer, getSourceScript(componentFile.fileName));

		for (const prop of result) {
			if (vnodeEventRE.test(prop.name)) {
				prop.name = 'onVue:' + prop.name['onVnode'.length]?.toLowerCase() + prop.name.slice('onVnode'.length + 1);
			}
			prop.default ??= defaults?.get(prop.name);
		}

		return result;
	}

	function getEvents() {
		const emitType = inferComponentEmit(typeChecker, componentType);

		if (emitType) {
			const calls = emitType.getCallSignatures();

			return calls.flatMap(call => {
				const {
					resolveEventSignature,
				} = createSchemaResolvers(ts, typeChecker, printer, language, getSourceScript, options, deprecatedOptions);

				// `emits: ['a', 'b']` puts all event names into one signature as a union
				const event = typeChecker.getTypeOfSymbol(call.parameters[0]!);

				return (event.isUnion() ? event.types : [event])
					.map(type => (type as ts.StringLiteralType).value)
					.filter(name => name)
					.map(name => resolveEventSignature(call, name));
			});
		}

		return [];
	}

	function getSlots() {
		const slotsType = inferComponentSlots(typeChecker, componentType);

		if (slotsType) {
			const properties = slotsType.getProperties();

			return properties.map(prop => {
				const {
					resolveSlotProperties,
				} = createSchemaResolvers(ts, typeChecker, printer, language, getSourceScript, options, deprecatedOptions);

				return resolveSlotProperties(prop);
			});
		}

		return [];
	}

	function getExposed() {
		const exposedType = inferComponentExposed(typeChecker, componentType);

		if (exposedType) {
			const propsType = inferComponentProps(typeChecker, componentType);
			const propsProperties = propsType?.getProperties() ?? [];
			const properties = exposedType.getProperties().filter(prop =>
				prop.declarations?.length
				// members of every instance (`$el`, `$props`, global properties such as `$router`) are not the component's
				&& !prop.declarations.every(isPublicInstanceMember)
				// Cross-check with props to avoid including props here
				&& (!propsProperties.length || !propsProperties.some(({ name }) => name === prop.name))
				// Exclude $slots
				&& prop.name !== '$slots'
			);

			return properties.map(prop => {
				const {
					resolveExposedProperties,
				} = createSchemaResolvers(ts, typeChecker, printer, language, getSourceScript, options, deprecatedOptions);

				return resolveExposedProperties(prop);
			});
		}

		return [];
	}

	function isPublicInstanceMember(declaration: ts.Declaration) {
		let parent = declaration.parent;
		while (parent) {
			if (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) {
				return publicInstanceInterfaces.has(parent.name.text);
			}
			parent = parent.parent;
		}
		return false;
	}

	function getName() {
		if (!componentFile) {
			return;
		}
		let decl = componentNode;

		// const __VLS_export = ...
		const text = componentFile.text.slice(decl.pos, decl.end);
		if ((!isVue || isSfcDefault) && text.includes(core.names.export)) {
			ts.forEachChild(componentFile, child2 => {
				if (ts.isVariableStatement(child2)) {
					for (const { name, initializer } of child2.declarationList.declarations) {
						if (name.getText() === core.names.export && initializer) {
							decl = initializer;
						}
					}
				}
			});
		}

		return core.parseOptionsFromExtression(ts, decl, componentFile)?.name?.node.text;
	}

	/**
	 * The documentation of the component: from the JSDoc of its node when it has one, otherwise from its symbol.
	 */
	function getDocs() {
		const jsDocs = ts.getJSDocCommentsAndTags(componentNode).filter(ts.isJSDoc);
		const jsDocTags = jsDocs
			.flatMap(jsDoc => jsDoc.tags ?? [])
			// `@type` only casts the component in js files
			.filter(tag => !ts.isJSDocTypeTag(tag));
		const comment = jsDocs.find(jsDoc => jsDoc.comment)?.comment;

		if (comment || jsDocTags.length) {
			return {
				description: typeof comment === 'string'
					? comment
					: comment?.map(part => part.text || '').join(''),
				tags: jsDocTags.map(tag => ({
					name: tag.tagName.text,
					text: ts.getTextOfJSDocComment(tag.comment),
				})),
			};
		}

		const symbol = typeChecker.getSymbolAtLocation(componentNode);
		if (!symbol) {
			return { description: undefined, tags: [] };
		}
		const { getJsDocTags } = createSchemaResolvers(
			ts,
			typeChecker,
			printer,
			language,
			getSourceScript,
			options,
			deprecatedOptions,
		);
		return {
			description: ts.displayPartsToString(symbol.getDocumentationComment(typeChecker)) || undefined,
			tags: getJsDocTags(symbol),
		};
	}
}

function isDefaultExport(ts: typeof import('typescript'), node: ts.Node) {
	return ts.isExportAssignment(node)
		|| (!!node.parent && ts.isExportAssignment(node.parent) && node.parent.expression === node)
		|| ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node))
			&& (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.ExportDefault) === ts.ModifierFlags.ExportDefault);
}

function isGeneratedExportDeclaration(ts: typeof import('typescript'), node: ts.Node) {
	if (
		!ts.isVariableDeclaration(node)
		|| !ts.isIdentifier(node.name)
		|| node.name.text !== core.names.export
		|| !node.initializer
		|| !node.parent
		|| !ts.isVariableDeclarationList(node.parent)
		|| !(node.parent.flags & ts.NodeFlags.Const)
	) {
		return false;
	}
	const statement = node.parent.parent;
	return !!statement
		&& ts.isVariableStatement(statement)
		&& !!statement.parent
		&& ts.isSourceFile(statement.parent)
		&& !statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
}

function getSfcName(
	ts: typeof import('typescript'),
	{ snapshot }: core.SourceScript,
	virtualCode: core.VueVirtualCode,
) {
	// Two checkers can share the same virtual code while holding different snapshots of the file.
	const ir = snapshot === virtualCode.snapshot ? virtualCode.ir : undefined;
	const codegen = ir && core.tsCodegen.get(ir);
	if (codegen) {
		return codegen.getScriptRanges()?.exportDefault?.options?.name?.node.text
			?? codegen.getScriptSetupRanges()?.defineOptions?.name;
	}

	const blocks = ir ?? core.parse(snapshot.getText(0, snapshot.getLength())).descriptor;
	const options = resolveFileVueCompilerOptions(ts, virtualCode, blocks.comments);
	const script = getScriptAst(blocks.script);
	const scriptSetup = getScriptAst(blocks.scriptSetup);
	const scriptName = script && core.parseScriptRanges(ts, script, options).exportDefault?.options?.name?.node.text;
	return scriptName ?? (scriptSetup && core.parseScriptSetupRanges(ts, scriptSetup, options).defineOptions?.name);

	function getScriptAst(block: { lang?: string; content: string; ast?: ts.SourceFile } | null | undefined) {
		const lang = block?.lang ?? 'js';
		if (block && validLangs.has(lang)) {
			return block.ast ?? ts.createSourceFile('.' + lang, block.content, ts.ScriptTarget.Latest);
		}
	}
}

function resolveFileVueCompilerOptions(
	ts: typeof import('typescript'),
	{ fileName, vueCompilerOptions }: core.VueVirtualCode,
	comments: string[],
) {
	const options = parseVueCompilerOptions(comments);
	if (!options) {
		return vueCompilerOptions;
	}
	const resolver = new core.CompilerOptionsResolver(ts, () => undefined);
	resolver.addConfig(options, path.dirname(fileName));
	return resolver.build(vueCompilerOptions);
}
