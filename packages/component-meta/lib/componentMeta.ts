import type { Node, ObjectLiteralElementLike, PropertyAssignment } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { Project, Signature, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import {
	inferComponentEmit,
	inferComponentEmitsOption,
	inferComponentExposed,
	inferComponentProps,
	inferComponentSlots,
} from './inferComponentTypes';
import { getDeclarationDocs } from './jsDoc';
import { findEmitsDeclaration, findPropDefaults, resolveDefaultOptionExpression } from './scriptSetup';
import type { ComponentMeta, EventMeta, ExposeMeta, PropMeta, SlotMeta, Tag, TypeScript } from './types';
import { createTypeTable, toDeclarations } from './typeTable';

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
	const symbol = (await getExports(project, fileName)).find(e => e.name === exportName);
	const declaration = await symbol?.valueDeclaration?.resolve();
	const componentNode = declaration && getComponentExpression(ts, declaration);
	if (!componentNode) {
		throw new Error(`Export '${exportName}' not found in '${fileName}'.`);
	}
	const componentType = await project.checker.getTypeAtLocation(componentNode);
	return await getComponentMetaOfType(ts, project, componentType, componentNode);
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

function getComponentExpression(ts: TypeScript, node: Node) {
	return ts.isExportAssignment(node)
		? node.expression
		: ts.isVariableDeclaration(node)
		? node.initializer
		: node;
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
	const declaration = componentNode && await resolveDeclaration(componentNode);
	const options = declaration && await getOptions(declaration);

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
		const properties = (await propsType.getProperties()).filter(prop => !eventProps.has(prop.name));
		const [types, defaults] = await Promise.all([
			properties.length ? checker.getTypeOfSymbol(properties) : [],
			getScriptSetupDefaults(),
		]);

		return await Promise.all(properties.map(async (prop, i): Promise<PropMeta> => {
			let name = prop.escapedName as string;
			const [nodes, docs] = await Promise.all([table.resolveNodes(prop.declarations), getDocs(prop)]);
			const options = getPropOptions(prop, nodes);
			const _default = options.default ?? defaults.get(name);
			if (vnodeEventRE.test(name)) {
				name = 'onVue:' + name['onVnode'.length]?.toLowerCase() + name.slice('onVnode'.length + 1);
			}
			return {
				name,
				required: options.required,
				default: _default,
				...docs,
				global: options.global,
				declarations: toDeclarations(ts, nodes),
				type: table.ref(types[i]!),
			};
		}));
	}

	/** The defaults that the script setup of a Vue file gives its props, by prop name. */
	async function getScriptSetupDefaults() {
		const result = new Map<string, string>();
		const node = declaration && isVueFileExport(declaration)
			? findPropDefaults(ts, declaration.getSourceFile())
			: undefined;
		if (!node) {
			return result;
		}
		const type = await checker.getTypeAtLocation(node);
		await Promise.all((await type.getProperties()).map(async prop => {
			const decl = (await table.resolveNodes(prop.declarations)).find(decl =>
				ts.isPropertyAssignment(decl) || ts.isMethodDeclaration(decl)
			);
			const value = decl && resolveDefaultOptionExpression(ts, decl as ObjectLiteralElementLike)?.getText();
			if (value !== undefined) {
				result.set(prop.escapedName as string, value);
			}
		}));
		return result;
	}

	function getPropOptions(prop: Symbol, nodes: Node[]) {
		let global = false;
		let _default: string | undefined;
		let required = !(prop.flags & ts.SymbolFlags.Optional);
		for (const decl of nodes) {
			if (isDeclaredIn(decl, publicPropsInterfaces)) {
				global = true;
			}
			if (ts.isPropertyAssignment(decl) && ts.isObjectLiteralExpression(decl.initializer)) {
				for (const option of decl.initializer.properties) {
					const key = ts.isPropertyAssignment(option) || ts.isMethodDeclaration(option)
						? option.name.getText()
						: undefined;
					if (key === 'default') {
						_default = resolveDefaultOptionExpression(ts, option)?.getText();
					}
					else if (key === 'required' && ts.isPropertyAssignment(option) && option.initializer.getText() === 'true') {
						required = true;
					}
				}
			}
		}
		return { global, default: _default, required };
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
				names: await getEventNames(signature),
			})),
		)).filter(({ names }) => names.length);
		if (!signatures.length) {
			return [];
		}
		const declared = await getDeclaredEvents();
		const events = await Promise.all(signatures.map(async ({ signature, names }): Promise<EventMeta[]> => {
			const [nodes, type] = await Promise.all([
				table.resolveNodes(signature.declaration ? [signature.declaration] : []),
				table.refSignature(signature, 1),
			]);
			return names.map(name => {
				const sameName = declared.filter(event => event.names.includes(name));
				// the signature is one of the declared ones itself, or Vue computed it from all of that name
				const same = sameName.filter(event => event.node && event.node === nodes[0]);
				const docs = same.length ? same : sameName.length ? sameName : nodes.map(node => getDeclarationDocs(ts, node));
				return {
					name,
					description: [...new Set(docs.map(doc => doc.description))].filter(text => !!text).join('\n'),
					tags: docs.flatMap(doc => doc.tags),
					declarations: toDeclarations(ts, nodes),
					type,
				};
			});
		}));
		return events.flat();
	}

	/** The event names that a signature takes: `emits: ['a', 'b']` gives `(event: 'a' | 'b', ...args) => void`. */
	async function getEventNames(signature: Signature): Promise<string[]> {
		const [nameSymbol] = await signature.getParameters();
		const nameType = nameSymbol && await checker.getTypeOfSymbol(nameSymbol);
		if (!nameType) {
			return [];
		}
		return (nameType.isUnionType() ? await nameType.getTypes() : [nameType])
			.flatMap(type => type.isStringLiteralType() && type.value ? [type.value] : []);
	}

	/** The call signatures and the properties that the component declares its events by, with their documentation. */
	async function getDeclaredEvents(): Promise<{ names: string[]; node?: Node; description: string; tags: Tag[] }[]> {
		const node = declaration && isVueFileExport(declaration)
			? findEmitsDeclaration(ts, declaration.getSourceFile())
			: undefined;
		const type = node
			? await checker.getTypeAtLocation(node)
			: await inferComponentEmitsOption(ts, checker, componentType);
		// the members of an array of event names are those of `Array`
		if (!type || await checker.isArrayLikeType(type)) {
			return [];
		}
		const events = await Promise.all(
			(type.isUnionType() ? await type.getTypes() : [type]).map(async type => {
				const [signatures, properties] = await Promise.all([type.getCallSignatures(), type.getProperties()]);
				return await Promise.all([
					...signatures.map(async signature => {
						const [names, [node]] = await Promise.all([
							getEventNames(signature),
							table.resolveNodes(signature.declaration ? [signature.declaration] : []),
						]);
						return { names, node, ...node ? getDeclarationDocs(ts, node) : { description: '', tags: [] } };
					}),
					...properties.map(async prop => ({ names: [prop.name], ...await getDocs(prop) })),
				]);
			}),
		);
		return events.flat();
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

	async function resolveDeclaration(node: Node) {
		const componentSymbol = await checker.getSymbolAtLocation(node);
		if (componentSymbol) {
			const symbol = componentSymbol.flags & ts.SymbolFlags.Alias
				? await checker.getAliasedSymbol(componentSymbol)
				: await componentType.getSymbol();
			node = await (symbol?.valueDeclaration ?? symbol?.declarations[0])?.resolve() ?? node;
		}
		return getComponentExpression(ts, node);
	}

	/** Whether `node` is what the default export of a file that a content mapper maps evaluates to. */
	function isVueFileExport(node: Node) {
		const sourceFile = node.getSourceFile();
		return !!sourceFile.contentMapper && sourceFile.statements.some(statement =>
			ts.isExportAssignment(statement)
			&& !statement.isExportEquals
			&& statement.expression.pos === node.pos
			&& statement.expression.end === node.end
		);
	}

	/** The options object of the component that `node` declares, if it is given as an object literal. */
	async function getOptions(node: Node) {
		// a Vue file exports a cast to `typeof <component>`, or the JSDoc type of it in JavaScript, first of an intersection
		// when the component says more of itself (what its attributes fall through to); the options are in the
		// initializer of that declaration
		if (isVueFileExport(node)) {
			const typeExpression = ts.getJSDocTags(node).filter(ts.isJSDocTypeTag)[0]?.typeExpression;
			const exportType = ts.isAsExpression(node)
				? node.type
				: typeExpression && ts.isJSDocTypeExpression(typeExpression)
				? typeExpression.type
				: undefined;
			const type = exportType && ts.isIntersectionTypeNode(exportType) ? exportType.types[0] : exportType;
			if (!type || !ts.isTypeQueryNode(type)) {
				return;
			}
			const symbol = await checker.getSymbolAtLocation(type.exprName);
			const component = await symbol?.valueDeclaration?.resolve();
			if (!component || !ts.isVariableDeclaration(component) || !component.initializer) {
				return;
			}
			node = component.initializer;
		}
		while (
			ts.isParenthesizedExpression(node)
			|| ts.isAssertionExpression(node)
			|| ts.isNonNullExpression(node)
			|| ts.isSatisfiesExpression(node)
		) {
			node = node.expression;
		}
		return ts.isObjectLiteralExpression(node)
			? node
			: ts.isCallExpression(node) && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])
			? node.arguments[0]
			: undefined;
	}

	function getOption(key: string) {
		return options?.properties.find(prop =>
			ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && prop.name.text === key
		) as PropertyAssignment | undefined;
	}

	function getName() {
		const initializer = getOption('name')?.initializer;
		return initializer && ts.isStringLiteral(initializer) ? initializer.text : undefined;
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
