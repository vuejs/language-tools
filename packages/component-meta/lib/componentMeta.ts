import type { Node, SignatureDeclaration } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Project, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import {
	getComponentExpression,
	getComponentOption,
	getComponentOptions,
	isVueFileExport,
	resolveComponentDeclaration,
	skipOuterExpressions,
} from './componentDeclaration.js';
import { getDeclaredEvents, getEventNames } from './declaredEvents.js';
import {
	getPropsProperties,
	inferComponentEmit,
	inferComponentExposed,
	inferComponentProps,
	inferComponentSlots,
} from './inferComponentTypes.js';
import { getDeclarationDocs } from './jsDoc.js';
import {
	findDestructuredDefaults,
	findPropDefaults,
	getPropertyKey,
	resolveDefaultOptionExpression,
} from './scriptSetup.js';
import type { ComponentMeta, EventMeta, ExposeMeta, PropMeta, SlotMeta, Tag, TypeScript } from './types.js';
import { createTypeTable, toDeclarations } from './typeTable.js';

const vnodeEventRE = /^onVnode[A-Z]/;
const publicPropsInterfaces = new Set([
	'PublicProps',
	'VNodeProps',
	// of a Vapor component
	'ReservedProps',
	'AllowedComponentProps',
	'ComponentCustomProps',
]);
const publicInstanceInterfaces = new Set([
	'ComponentPublicInstance',
	// global properties, augmented by plugins such as vue-router and vue-i18n
	'ComponentCustomProperties',
]);

/** The names of a file's exports. Throws if the file is not part of `project`. */
export async function getExportNames(project: Project, fileName: string): Promise<string[]> {
	return (await getExports(project, fileName)).map(e => e.name);
}

/**
 * The metadata of a component exported from a file. Throws if the file or the export is not found in `project`.
 */
export async function getComponentMeta(
	ts: TypeScript,
	project: Project,
	fileName: string,
	exportName = 'default',
): Promise<ComponentMeta> {
	const { checker } = project;
	let symbol = (await getExports(project, fileName)).find(e => e.name === exportName);
	// `export { A }`, `export { default as A } from '…'` and `export default A` name a value declared elsewhere
	if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
		symbol = await checker.getAliasedSymbol(symbol);
	}
	const declaration = await symbol?.valueDeclaration?.resolve();
	if (!symbol || !declaration) {
		throw new Error(`Export '${exportName}' not found in '${fileName}'.`);
	}
	// the type as importers see it: for an annotated `export const`, the annotated type
	const componentType = await checker.getTypeOfSymbol(symbol);
	return await getComponentMetaOfType(ts, project, componentType, getComponentExpression(ts, declaration));
}

async function getExports(project: Project, fileName: string) {
	const { checker, program } = project;
	fileName = fileName.replace(/\\/g, '/');
	if (!await program.getSourceFile(fileName)) {
		throw new Error(`'${fileName}' is not part of the project.`);
	}
	const moduleSymbol = await checker.getSymbolOfSourceFile(fileName);
	return moduleSymbol ? await checker.getExportsOfModule(moduleSymbol) : [];
}

/**
 * The metadata of a component of type `componentType`. `componentNode` is the component's declaration, or a node
 * referring to it, from which the name, description and script setup defaults are read.
 */
export async function getComponentMetaOfType(
	ts: TypeScript,
	project: Project,
	componentType: Type,
	componentNode: Node | undefined,
): Promise<ComponentMeta> {
	const { checker } = project;
	const table = createTypeTable(ts, project);
	const declaration = componentNode && await resolveComponentDeclaration(ts, checker, componentType, componentNode);
	const options = declaration ? getComponentOptions(ts, declaration) : [];

	const [events, slots, exposed, docs] = await Promise.all([
		getEvents(),
		getSlots(),
		getExposed(),
		getComponentDocs(),
	]);
	const props = await getProps(events);
	await table.flush();

	const members = [...props, ...events, ...slots, ...exposed];
	const { types, map } = table.finish(members.map(member => member.type));
	for (const member of members) {
		member.type = map(member.type);
	}
	return {
		name: getName(),
		description: docs.description,
		tags: docs.tags,
		props,
		events,
		slots,
		exposed,
		types,
	};

	async function getProps(events: EventMeta[]): Promise<PropMeta[]> {
		const propsType = await inferComponentProps(checker, componentType);
		if (!propsType) {
			return [];
		}
		const eventProps = new Set(
			events.map(event => `on${event.name.charAt(0).toUpperCase()}${event.name.slice(1)}`),
		);
		const properties = (await getPropsProperties(checker, propsType)).filter(prop => !eventProps.has(prop.name));
		const symbols = properties.flatMap(prop => prop.symbols);
		const [symbolTypes, defaults] = await Promise.all([
			symbols.length ? checker.getTypeOfSymbol(symbols) : [],
			getScriptSetupDefaults(),
		]);
		const typeOfSymbol = new Map(symbols.map((symbol, i) => [symbol, symbolTypes[i]!]));

		return await Promise.all(properties.map(async ({ symbols, optional, ...prop }): Promise<PropMeta> => {
			let { name } = prop;
			const types = symbols.map(symbol => typeOfSymbol.get(symbol)!);
			const [type, sources] = await Promise.all([
				optional ? table.refOptional(types) : table.ref(types[0]!),
				Promise.all(symbols.map(async symbol => {
					const [nodes, docs] = await Promise.all([table.resolveNodes(symbol.declarations), getDocs(symbol)]);
					return { nodes, docs };
				})),
			]);
			const nodes = [...new Set(sources.flatMap(source => source.nodes))];
			// members of a union can have a property of the same declaration
			const docs = sources
				.filter(({ nodes: [node] }, i) => !node || sources.findIndex(source => source.nodes[0] === node) === i)
				.map(source => source.docs);
			const options = getPropOptions(symbols[0]!, nodes);
			const members = [...options.defaults, ...defaults.get(name) ?? []];
			const takesFunction = members.length > 0 && (await Promise.all(types.map(isFunctionProp))).every(Boolean);
			const _default = members
				.map(member => resolveDefaultOptionExpression(ts, member, takesFunction)?.getText())
				.find(text => text !== undefined);
			if (vnodeEventRE.test(name)) {
				name = 'onVue:' + name['onVnode'.length]?.toLowerCase() + name.slice('onVnode'.length + 1);
			}
			return {
				name,
				required: options.required && !optional,
				default: _default,
				description: [...new Set(docs.map(({ description }) => description))].filter(text => !!text).join('\n'),
				tags: docs.flatMap(({ tags }) => tags),
				global: options.global,
				declarations: toDeclarations(ts, nodes),
				type,
			};
		}));
	}

	/**
	 * Whether a prop of type `type` takes nothing but functions. Vue gives such a prop (`type: Function`) its `default` as
	 * it is, and calls a function that is the default of any other prop for the value.
	 */
	async function isFunctionProp(type: Type) {
		const types = (type.isUnionType() ? await type.getTypes() : [type])
			.filter(type => !(type.flags & ts.TypeFlags.Undefined));
		const areFunctions = await Promise.all(
			types.map(async type =>
				(await type.getCallSignatures()).length > 0 || (await type.getSymbol())?.name === 'Function'
			),
		);
		return types.length > 0 && areFunctions.every(isFunction => isFunction);
	}

	/** The nodes that the script setup of a Vue file gives the defaults of its props in, by prop name. */
	async function getScriptSetupDefaults() {
		const result = new Map<string, Node[]>();
		const node = declaration && isVueFileExport(ts, declaration)
			? findPropDefaults(ts, declaration.getSourceFile())
			: undefined;
		if (!node) {
			return result;
		}
		const type = await checker.getTypeAtLocation(node);
		const destructured = findDestructuredDefaults(ts, node.getSourceFile());
		await Promise.all((await type.getProperties()).map(async prop => {
			const element = destructured.get(prop.name);
			result.set(prop.name, element ? [element] : await table.resolveNodes(prop.declarations));
		}));
		return result;
	}

	function getPropOptions(prop: Symbol, nodes: Node[]) {
		let global = false;
		const defaults: Node[] = [];
		let required = !(prop.flags & ts.SymbolFlags.Optional);
		for (const decl of nodes) {
			if (isDeclaredIn(decl, publicPropsInterfaces)) {
				global = true;
			}
			if (ts.isPropertyAssignment(decl) && ts.isObjectLiteralExpression(decl.initializer)) {
				for (const option of decl.initializer.properties) {
					const key = ts.isPropertyAssignment(option) || ts.isMethodDeclaration(option)
						? getPropertyKey(ts, option.name)
						: undefined;
					if (key === 'default') {
						defaults.push(option);
					}
					else if (key === 'required' && ts.isPropertyAssignment(option) && option.initializer.getText() === 'true') {
						required = true;
					}
				}
			}
		}
		return { global, defaults, required };
	}

	/** Whether `declaration` is a member of an interface or type alias named in `interfaces`. */
	function isDeclaredIn(declaration: Node, interfaces: Set<string>): boolean {
		let parent = declaration.parent;
		while (parent) {
			if (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) {
				return interfaces.has(parent.name.text);
			}
			parent = parent.parent;
		}
		return false;
	}

	async function getEvents(): Promise<EventMeta[]> {
		const emitType = await inferComponentEmit(checker, componentType);
		if (!emitType) {
			return [];
		}
		const signatures = (await Promise.all(
			(await emitType.getCallSignatures()).map(async signature => ({
				signature,
				names: await getEventNames(checker, signature),
			})),
		)).filter(({ names }) => names.length);
		if (!signatures.length) {
			return [];
		}
		const declared = await getDocumentedEvents();
		const events = await Promise.all(signatures.map(async ({ signature, names }): Promise<EventMeta[]> => {
			const [nodes, type] = await Promise.all([
				table.resolveNodes(signature.declaration ? [signature.declaration] : []),
				table.refSignature(signature, 1),
			]);
			const declarations = names.map(name => {
				const sameName = declared.filter(event => event.names.includes(name));
				// the signature is one of the declared ones itself, or Vue computed it from all of that name
				const same = sameName.filter(event => nodes[0] && event.nodes.includes(nodes[0]));
				return same.length ? same : sameName;
			});
			// a signature that declares its events itself, as the `$emit` of a class does
			const own = nodes[0] && declarations.some(({ length }) => !length) && !await isComputedEvent(nodes[0])
				? [{ nodes, ...getDeclarationDocs(ts, nodes[0]) }]
				: [];
			return names.map((name, i) => {
				const sources = declarations[i]!.length ? declarations[i]! : own;
				return {
					name,
					description: [...new Set(sources.map(source => source.description))].filter(text => !!text).join('\n'),
					tags: sources.flatMap(source => source.tags),
					declarations: toDeclarations(ts, sources.flatMap(source => source.nodes)),
					type,
				};
			});
		}));
		return events.flat();
	}

	/** Whether Vue computes the signature `node` for each event: the name that it takes is then a type parameter. */
	async function isComputedEvent(node: Node) {
		const [name] = (node as SignatureDeclaration).parameters;
		const type = name && await checker.getTypeAtLocation(name);
		return !!type && !!(type.flags & ts.TypeFlags.Instantiable);
	}

	/** What the component declares its events by, with the documentation of it. */
	async function getDocumentedEvents(): Promise<
		{ names: string[]; nodes: Node[]; description: string; tags: Tag[] }[]
	> {
		const events = await getDeclaredEvents(ts, checker, componentType, declaration);
		return await Promise.all(events.map(async ({ names, signature, property, literal }) => {
			if (property) {
				const [nodes, docs] = await Promise.all([table.resolveNodes(property.declarations), getDocs(property)]);
				return { names, nodes, ...docs };
			}
			// a string of an array has no documentation of its own
			if (literal) {
				return { names, nodes: [literal], description: '', tags: [] };
			}
			const nodes = await table.resolveNodes(signature.declaration ? [signature.declaration] : []);
			return { names, nodes, ...nodes[0] ? getDeclarationDocs(ts, nodes[0]) : { description: '', tags: [] } };
		}));
	}

	async function getSlots(): Promise<SlotMeta[]> {
		const slotsType = await inferComponentSlots(checker, componentType);
		if (!slotsType) {
			return [];
		}
		return await Promise.all((await slotsType.getProperties()).map(async (prop): Promise<SlotMeta> => {
			const [slotPropsType, docs, nodes] = await Promise.all([
				getSlotPropsType(prop),
				getDocs(prop),
				table.resolveNodes(prop.declarations),
			]);
			return { name: prop.name, ...docs, declarations: toDeclarations(ts, nodes), type: table.ref(slotPropsType) };
		}));
	}

	async function getSlotPropsType(slot: Symbol) {
		const slotType = await checker.getNonNullableType(await checker.getTypeOfSymbol(slot));
		const [signature] = await slotType.getCallSignatures();
		const params = signature ? await signature.getParameters() : [];
		const paramType = params[0] && await checker.getTypeOfSymbol(params[0]);
		// the props of a slot written with a rest parameter, `(...args: [props: P]) => any`, are its first element
		if (paramType && signature!.hasRestParameter && params.length === 1 && paramType.isTypeReference()) {
			return (await checker.getTypeArguments(paramType))[0] ?? await checker.getAnyType();
		}
		return paramType ?? await checker.getAnyType();
	}

	async function getExposed(): Promise<ExposeMeta[]> {
		const exposedType = await inferComponentExposed(checker, componentType);
		if (!exposedType) {
			return [];
		}
		const propsType = await inferComponentProps(checker, componentType);
		const propsProperties = await propsType?.getProperties() ?? [];
		const candidates = (await exposedType.getProperties()).filter(prop =>
			prop.declarations.length
			// Cross-check with props to avoid including props here
			&& !propsProperties.some(({ name }) => name === prop.name)
			// Exclude $slots
			&& prop.name !== '$slots'
		);
		const candidateNodes = await Promise.all(candidates.map(prop => table.resolveNodes(prop.declarations)));
		// members of every instance (`$el`, `$props`, global properties such as `$router`) are not the component's
		const exposed = candidates.flatMap((prop, i) => {
			const nodes = candidateNodes[i]!;
			return nodes.length && nodes.every(node => isDeclaredIn(node, publicInstanceInterfaces)) ? [] : [{ prop, nodes }];
		});
		const types = exposed.length ? await checker.getTypeOfSymbol(exposed.map(({ prop }) => prop)) : [];
		return await Promise.all(exposed.map(async ({ prop, nodes }, i): Promise<ExposeMeta> => ({
			name: prop.name,
			...await getDocs(prop),
			declarations: toDeclarations(ts, nodes),
			type: table.ref(types[i]!),
		})));
	}

	async function getDocs(symbol: Symbol) {
		const [description, tags] = await Promise.all([
			checker.getDocumentationCommentOfSymbol(symbol),
			checker.getJsDocTagsOfSymbol(symbol),
		]);
		return {
			description,
			tags: tags.map(tag => ({ name: tag.name, text: tag.text })),
		};
	}

	function getName() {
		const initializer = getComponentOption(ts, options, 'name');
		const value = initializer && skipOuterExpressions(ts, initializer);
		return value && ts.isStringLiteralLikeNode(value) ? value.text : undefined;
	}

	/**
	 * The documentation of the component: from the JSDoc of its declaration when that has any, otherwise from its
	 * symbol.
	 */
	async function getComponentDocs(): Promise<{ description?: string; tags: Tag[] }> {
		if (!declaration) {
			return { tags: [] };
		}
		const docs = getDeclarationDocs(ts, declaration);
		// `@type` types the export of a JavaScript file; it is not documentation of the component
		const tags = docs.tags.filter(tag => tag.name !== 'type');
		if (docs.description || tags.length) {
			return { description: docs.description || undefined, tags };
		}

		const symbol = await checker.getSymbolAtLocation(declaration);
		if (!symbol) {
			return { tags: [] };
		}
		const symbolDocs = await getDocs(symbol);
		return { description: symbolDocs.description || undefined, tags: symbolDocs.tags };
	}
}
