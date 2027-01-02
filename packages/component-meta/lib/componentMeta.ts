import * as core from '@vue/language-core';
import type * as ts from 'typescript';
import {
	getEventNames,
	getPropsProperties,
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

		const properties = getPropsProperties(ts, typeChecker, propsType);
		const eventProps = new Set(
			meta.events.map(event => `on${event.name.charAt(0).toUpperCase()}${event.name.slice(1)}`),
		);

		result = properties
			.map(({ property, optional }) => {
				const {
					resolveNestedProperties,
				} = createSchemaResolvers(ts, typeChecker, printer, getSourceScript, options, deprecatedOptions);

				return resolveNestedProperties(property, optional);
			})
			.filter((prop): prop is PropertyMeta => !!prop && !eventProps.has(prop.name));

		const defaults = isVueFileComponent()
			? getDefaultsFromScriptSetup(
				ts,
				printer,
				getSourceScript(componentFile.fileName),
				new Set(result.filter(prop => isFunctionProp(ts, prop.getTypeObject())).map(prop => prop.name)),
			)
			: undefined;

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
			const declarations = getEventDeclarations();

			return calls.flatMap(call => {
				const {
					resolveEventSignature,
				} = createSchemaResolvers(ts, typeChecker, printer, getSourceScript, options, deprecatedOptions);

				return getEventNames(typeChecker, call)
					.map(name => resolveEventSignature(call, name, declarations.get(name)));
			});
		}

		return [];
	}

	/**
	 * The properties (`save: [id: number]`) and the call signatures (`(e: 'save', id: number): void`) that declare each
	 * event. Vue computes the type of `$emit` from them, and a computed signature does not have their documentation.
	 */
	function getEventDeclarations() {
		const result = new Map<string, (ts.Symbol | ts.Signature)[]>();
		const defineEmitsType = getDefineEmitsType();
		addAll(defineEmitsType ?? getEmitsOptionType(componentType));
		if (!defineEmitsType && !result.size) {
			// the options of the `<script>` beside `<script setup>`, which are not those of a generic component, nor of one
			// whose `<script>` does not show them, as in `{ ...base }`
			addAll(getEmitsOptionType(getScriptComponentType()));
		}

		return result;

		function addAll(type: ts.Type | undefined) {
			const types = (type?.isUnion() ? type.types : type ? [type] : [])
				// the properties of `emits: ['save']` are those of an array
				.filter(type => !typeChecker.isArrayLikeType(type));

			for (const type of types) {
				for (const property of type.getProperties()) {
					// a computed one, as those of `Record` and of the option that Vue computes from a type, has no declarations
					if (property.declarations?.length) {
						add(property.getName(), property);
					}
				}
				for (const call of type.getCallSignatures()) {
					getEventNames(typeChecker, call).forEach(name => add(name, call));
				}
			}
		}

		function add(name: string, declaration: ts.Symbol | ts.Signature) {
			const declarations = result.get(name);
			if (declarations) {
				declarations.push(declaration);
			}
			else {
				result.set(name, [declaration]);
			}
		}
	}

	function getEmitsOptionType(type: ts.Type | undefined) {
		const emitsOption = type?.getProperty('emits');
		return emitsOption && typeChecker.getTypeOfSymbol(emitsOption);
	}

	function getScriptComponentType() {
		const declaration = isVueFileComponent()
			? componentFile.statements
				.flatMap(statement => ts.isVariableStatement(statement) ? statement.declarationList.declarations : [])
				.find(({ name }) => ts.isIdentifier(name) && name.text === core.names.self)
			: undefined;
		return declaration && typeChecker.getTypeAtLocation(declaration);
	}

	/** The type argument of `defineEmits`, or the type of the options it is given. */
	function getDefineEmitsType() {
		const sourceScript = isVueFileComponent() ? getSourceScript(componentFile.fileName) : undefined;
		const virtualCode = sourceScript?.generated?.root as core.VueVirtualCode | undefined;
		const serviceScript = virtualCode
			&& sourceScript!.generated!.languagePlugin.typescript?.getServiceScript(virtualCode);
		const scriptSetup = virtualCode?.ir.scriptSetup;
		const defineEmits = virtualCode && core.tsCodegen.get(virtualCode.ir)?.getScriptSetupRanges()?.defineEmits;
		if (!serviceScript || !scriptSetup || !defineEmits) {
			return;
		}
		const { code } = serviceScript;
		// in the program of a TypeScript plugin, the code comes after the text of the Vue file
		const codeOffset = componentFile.text.length - code.text.length;
		// by its place, not by its name: `<script>` and the functions of the setup may call a function of that name, too
		const starts = [
			...core.getMapper(sourceScript!, code).toGeneratedLocation(scriptSetup.startTagEnd + defineEmits.exp.start),
		].map(([start]) => codeOffset + start);
		const call = componentFile.forEachChild(function visit(node): ts.CallExpression | undefined {
			return ts.isCallExpression(node)
					&& ts.isIdentifier(node.expression)
					&& starts.includes(node.expression.getStart(componentFile))
				? node
				: node.forEachChild(visit);
		});
		const emits = call?.typeArguments?.[0] ?? call?.arguments[0];
		return emits && typeChecker.getTypeAtLocation(emits);
	}

	function getSlots() {
		const slotsType = inferComponentSlots(typeChecker, componentType);

		if (slotsType) {
			const properties = slotsType.getProperties();

			return properties.map(prop => {
				const {
					resolveSlotProperties,
				} = createSchemaResolvers(ts, typeChecker, printer, getSourceScript, options, deprecatedOptions);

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
				} = createSchemaResolvers(ts, typeChecker, printer, getSourceScript, options, deprecatedOptions);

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

	// `export default {} as typeof __VLS_export` or `const __VLS_export = ...`: the component of a Vue file
	function isVueFileComponent() {
		return componentFile.text.slice(componentNode.pos, componentNode.end).includes(core.names.export);
	}

	function getName() {
		if (isVueFileComponent()) {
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
