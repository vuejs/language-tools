import type { MethodDeclaration, Node, PropertyAssignment } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Project, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import {
	inferComponentEmit,
	inferComponentExposed,
	inferComponentProps,
	inferComponentSlots,
} from './inferComponentTypes';
import { resolveDefaultOptionExpression } from './scriptSetup';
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
		const [types, optionDeclarations] = await Promise.all([
			properties.length ? checker.getTypeOfSymbol(properties) : [],
			getPropsOptionDeclarations(),
		]);

		return await Promise.all(properties.map(async (prop, i): Promise<PropMeta> => {
			let name = prop.escapedName as string;
			const [nodes, docs] = await Promise.all([table.resolveNodes(prop.declarations), getDocs(prop)]);
			const options = getPropOptions(prop, nodes);
			const _default = options.default ?? getDefault(optionDeclarations.get(name) ?? [], nodes);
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

	/** The declarations of the properties of the type of the props option, by property name. */
	async function getPropsOptionDeclarations() {
		const result = new Map<string, Node[]>();
		const initializer = getOption('props')?.initializer;
		if (!initializer) {
			return result;
		}
		const type = await checker.getTypeAtLocation(initializer);
		await Promise.all((await type.getProperties()).map(async prop => {
			result.set(prop.escapedName as string, await table.resolveNodes(prop.declarations));
		}));
		return result;
	}

	/**
	 * The default that the props option gives a prop: script setup defaults reach the type of the props option as
	 * declarations of its properties, `name: value`, that are not declarations of the prop itself.
	 */
	function getDefault(optionDeclarations: Node[], propDeclarations: Node[]) {
		const isSame = (a: Node, b: Node) =>
			a.pos === b.pos && a.end === b.end && a.getSourceFile().fileName === b.getSourceFile().fileName;
		const decl = optionDeclarations.find(decl =>
			(ts.isPropertyAssignment(decl) || ts.isMethodDeclaration(decl))
			&& !propDeclarations.some(node => isSame(node, decl))
		) as PropertyAssignment | MethodDeclaration | undefined;
		return decl && resolveDefaultOptionExpression(ts, decl)?.getText();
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
		const events = await Promise.all(
			(await emitType.getCallSignatures()).map(async (signature): Promise<EventMeta[]> => {
				const [nameSymbol] = await signature.getParameters();
				const nameType = nameSymbol && await checker.getTypeOfSymbol(nameSymbol);
				if (!nameType) {
					return [];
				}
				// one signature can take several event names: `emits: ['a', 'b']` gives `(event: 'a' | 'b', ...args) => void`
				const names = (nameType.isUnionType() ? await nameType.getTypes() : [nameType])
					.flatMap(type => type.isStringLiteralType() && type.value ? [type.value] : []);
				if (!names.length) {
					return [];
				}
				const [nodes, type] = await Promise.all([
					table.resolveNodes(signature.declaration ? [signature.declaration] : []),
					table.refSignature(signature, 1),
				]);
				return names.map(name => ({
					name,
					// Interim: the documentation of the call signature belongs here, which TS 7.1 does not expose for signatures
					// (upstream ask TS-5); exit: read it once `Signature` or the checker gives it, and the
					// 'reference-type-events w/ documentation' test passes.
					description: '',
					tags: [],
					declarations: toDeclarations(ts, nodes),
					type,
				}));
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
		const jsDocs = ts.getJSDocCommentsAndTags(declaration).filter(ts.isJSDoc);
		const tags = jsDocs
			.flatMap(jsDoc => jsDoc.tags ?? [])
			// `@type` types the export of a JavaScript file; it is not documentation of the component
			.filter(tag => !ts.isJSDocTypeTag(tag));
		const description = jsDocs
			.map(jsDoc => jsDoc.comment && ts.getTextOfJSDocComment(jsDoc.comment))
			.find(text => !!text);
		if (description || tags.length) {
			return {
				description,
				tags: tags.map(tag => ({ name: tag.tagName.text, text: ts.getTextOfJSDocComment(tag.comment) })),
			};
		}

		const symbol = await checker.getSymbolAtLocation(declaration);
		if (!symbol) {
			return { tags: [] };
		}
		const symbolDocs = await getDocs(symbol);
		return { description: symbolDocs.description || undefined, tags: symbolDocs.tags };
	}
}
