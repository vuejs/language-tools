import * as core from '@vue/language-core';
import type * as ts from 'typescript';
import {
	inferComponentEmit,
	inferComponentExposed,
	inferComponentProps,
	inferComponentSlots,
	inferComponentType,
} from './helpers';
import { createSchemaResolvers } from './schemaResolvers';
import { getDefaultsFromScriptSetup, isFunctionProp } from './scriptSetup';
import type { ComponentMeta, MetaCheckerSchemaOptions, PropertyMeta } from './types';

const vnodeEventRE = /^onVnode[A-Z]/;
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

	let name: string | undefined;
	let docs: ReturnType<typeof getDocs> | undefined;
	let type: ReturnType<typeof getType> | undefined;
	let props: ReturnType<typeof getProps> | undefined;
	let events: ReturnType<typeof getEvents> | undefined;
	let slots: ReturnType<typeof getSlots> | undefined;
	let exposed: ReturnType<typeof getExposed> | undefined;

	const meta = {
		get name() {
			return name ?? (name = getName());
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

		const defaults = getDefaultsFromScriptSetup(
			ts,
			printer,
			getSourceScript(componentFile.fileName),
			new Set(result.filter(prop => isFunctionProp(ts, prop.getTypeObject())).map(prop => prop.name)),
		);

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
		// `export default {} as typeof __VLS_export` or `const __VLS_export = ...`: the component of a Vue file
		if (componentFile.text.slice(componentNode.pos, componentNode.end).includes(core.names.export)) {
			const virtualCode = getSourceScript(componentFile.fileName)?.generated?.root as core.VueVirtualCode | undefined;
			const codegen = virtualCode && core.tsCodegen.get(virtualCode.ir);
			// Vue spreads the options of `defineOptions` after those of `<script>`
			return codegen?.getScriptSetupRanges()?.defineOptions?.name
				?? codegen?.getScriptRanges()?.exportDefault?.options?.name?.node.text;
		}
		return core.parseOptionsFromExtression(ts, componentNode, componentFile)?.name?.node.text;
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
