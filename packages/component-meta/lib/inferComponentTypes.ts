import type { Node, TypeNode } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Checker, Symbol, Type, TypeReference } from 'typescript/async' with { 'resolution-mode': 'import' };
import type { TypeScript } from './types.js';

export async function inferComponentType(componentType: Type) {
	if ((await componentType.getConstructSignatures()).length) {
		return 1;
	}
	if ((await componentType.getCallSignatures()).length) {
		return 2;
	}
}

export async function inferComponentProps(
	checker: Checker,
	componentType: Type,
): Promise<Type | undefined> {
	for (const sig of await componentType.getConstructSignatures()) {
		const props = await findProperty(checker, await sig.getReturnType(), '$props');
		if (props) {
			return props;
		}
	}

	for (const sig of await componentType.getCallSignatures()) {
		const [props] = await sig.getParameters();
		if (props) {
			return await checker.getTypeOfSymbol(props);
		}
	}
}

/**
 * The properties of `propsType`, the type of the props of a component. TypeScript gives a union,
 * `{ kind: 'link'; href: string } | { kind: 'button' }`, only those that all its members have. The component has the other
 * ones, too, and a tag can leave them out: these are `optional`, with a symbol of each member that has them.
 */
export async function getPropsProperties(
	checker: Checker,
	propsType: Type,
): Promise<{ name: string; symbols: Symbol[]; optional: boolean }[]> {
	const properties = await checker.getPropertiesOfType(propsType);
	if (!propsType.isUnionType()) {
		return properties.map(symbol => ({ name: symbol.name, symbols: [symbol], optional: false }));
	}
	const members = await Promise.all((await propsType.getTypes()).map(type => checker.getPropertiesOfType(type)));
	const symbols = new Map<string, Symbol[]>();
	for (const symbol of members.flat()) {
		const ofName = symbols.get(symbol.name);
		if (ofName) {
			ofName.push(symbol);
		}
		else {
			symbols.set(symbol.name, [symbol]);
		}
	}
	const ofAll = new Map(properties.map(symbol => [symbol.name, symbol]));
	return [...symbols].map(([name, symbols]) => {
		// an index signature of another member gives the union a property of any name
		const optional = symbols.length < members.length;
		const symbol = optional ? undefined : ofAll.get(name);
		return { name, symbols: symbol ? [symbol] : symbols, optional };
	});
}

/** Where following the links of a component stops: more targets than a chain of components has. */
const maxFallthroughTargets = 64;

/**
 * What the attributes of a component fall through to, nearest level first: each target with the type of its props.
 * A component names what receives its attributes (`__VLS_ft`; a generic one in the context its call
 * returns), which may name its own in turn. Of the alternatives of a level (a union) one renders; several
 * receivers (`__VLS_ftAll`) all get the attributes. Type checking never builds this list: a call site looks up the
 * names it writes.
 */
export async function inferFallthroughTargets(
	checker: Checker,
	componentType: Type,
	seen = new Set<Type>(),
): Promise<{ target: Type; props: Type | undefined }[]> {
	const result: { target: Type; props: Type | undefined }[] = [];
	const link = await getFallthroughLink(checker, componentType);
	for (const target of link ? await getFallthroughTargets(checker, link) : []) {
		// a component that renders itself names itself
		if (seen.has(target) || seen.size >= maxFallthroughTargets) {
			continue;
		}
		seen.add(target);
		result.push({
			target,
			props: await inferComponentProps(checker, target) ?? await findContextProperty(checker, target, 'props'),
		});
		result.push(...await inferFallthroughTargets(checker, target, seen));
	}
	return result;
}

async function getFallthroughLink(checker: Checker, type: Type) {
	const link = await findProperty(checker, type, '__VLS_ft');
	if (link) {
		return link;
	}
	for (const sig of await type.getCallSignatures()) {
		const ofCall = await findContextProperty(checker, await sig.getReturnType(), '__VLS_ft');
		if (ofCall) {
			return ofCall;
		}
	}
	return await findContextProperty(checker, type, '__VLS_ft');
}

async function findContextProperty(checker: Checker, type: Type, property: string) {
	const ctx = await findProperty(checker, type, '__ctx');
	return ctx && await findProperty(checker, await checker.getNonNullableType(ctx), property);
}

/**
 * The alternatives (a union) and the receivers (`__VLS_ftAll`) of a link, each by itself; none of `never`, the link of
 * a component that nothing receives the attributes of.
 */
async function getFallthroughTargets(checker: Checker, type: Type): Promise<Type[]> {
	if (type === await checker.getNeverType()) {
		return [];
	}
	if (type.isUnionType()) {
		const targets: Type[] = [];
		for (const member of await type.getTypes()) {
			targets.push(...await getFallthroughTargets(checker, member));
		}
		return targets;
	}
	const all = await type.getProperty('__VLS_ftAll');
	if (all) {
		const receivers = await checker.getTypeOfSymbol(all);
		const targets: Type[] = [];
		for (let i = 0;; i++) {
			const receiver = await receivers.getProperty(String(i));
			if (!receiver) {
				break;
			}
			targets.push(...await getFallthroughTargets(checker, await checker.getTypeOfSymbol(receiver)));
		}
		return targets;
	}
	return [type];
}

export async function inferComponentSlots(
	checker: Checker,
	componentType: Type,
): Promise<Type | undefined> {
	for (const sig of await componentType.getConstructSignatures()) {
		const retType = await sig.getReturnType();
		const slots = await findProperty(checker, retType, await isVaporInstance(retType) ? 'slots' : '$slots');
		if (slots) {
			return slots;
		}
	}

	for (const sig of await componentType.getCallSignatures()) {
		// a generic component of a Vue file: its context parameter has every slot optional, as Vue passes them, and the
		// slots it declares are in the context that its call returns
		const declared = await findContextProperty(checker, await sig.getReturnType(), 'slots');
		if (declared) {
			return declared;
		}
		const ctxParam = (await sig.getParameters())[1];
		if (ctxParam) {
			const slots = await findProperty(checker, await checker.getTypeOfSymbol(ctxParam), 'slots');
			if (slots) {
				return slots;
			}
		}
	}
}

export async function inferComponentEmit(
	checker: Checker,
	componentType: Type,
): Promise<Type | undefined> {
	for (const sig of await componentType.getConstructSignatures()) {
		const retType = await sig.getReturnType();
		const emit = await findProperty(checker, retType, await isVaporInstance(retType) ? 'emit' : '$emit');
		if (emit) {
			return emit;
		}
	}

	for (const sig of await componentType.getCallSignatures()) {
		const ctxParam = (await sig.getParameters())[1];
		if (ctxParam) {
			const emit = await findProperty(checker, await checker.getTypeOfSymbol(ctxParam), 'emit');
			if (emit) {
				return emit;
			}
		}
	}
}

/**
 * The type that a component declares its events by: the options of its `emits`, or the type argument of `defineEmits`.
 * The signatures of its `$emit` are computed by Vue from that, and lead to no declaration of an event.
 *
 * It is the type argument that the `emits` option of Vue's options interface is declared with: the type of that option
 * is an intersection, in which TypeScript no longer knows `TypeEmitsToOptions<T>`.
 */
export async function inferComponentEmitsOption(
	ts: TypeScript,
	checker: Checker,
	componentType: Type,
): Promise<Type | undefined> {
	for (const type of componentType.isIntersectionType() ? await componentType.getTypes() : [componentType]) {
		const option = type.isTypeReference() ? await type.getProperty('emits') : undefined;
		const declaration = await option?.valueDeclaration?.resolve();
		if (!declaration || !ts.isPropertySignatureDeclaration(declaration) || !declaration.type) {
			continue;
		}
		const index = findTypeParameter(ts, declaration.type, declaration.parent);
		const emits = index >= 0 ? (await checker.getTypeArguments(type as TypeReference))[index] : undefined;
		if (emits) {
			const isTypeEmits = (await emits.getAliasSymbol())?.name === 'TypeEmitsToOptions';
			return isTypeEmits ? (await emits.getAliasTypeArguments())[0] : emits;
		}
	}
}

/** The index of the type parameter of `owner` that `type`, `P` or a union or an intersection with it, names first. */
function findTypeParameter(ts: TypeScript, type: TypeNode, owner: Node): number {
	if (ts.isParenthesizedTypeNode(type)) {
		return findTypeParameter(ts, type.type, owner);
	}
	if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
		return type.types.map(type => findTypeParameter(ts, type, owner)).find(index => index >= 0) ?? -1;
	}
	if (ts.isTypeReferenceNode(type) && ts.isInterfaceDeclaration(owner)) {
		const name = type.typeName.getText();
		return owner.typeParameters?.findIndex(param => param.name.text === name) ?? -1;
	}
	return -1;
}

export async function inferComponentExposed(
	checker: Checker,
	componentType: Type,
): Promise<Type | undefined> {
	for (const sig of await componentType.getConstructSignatures()) {
		const retType = await sig.getReturnType();
		if (await isVaporInstance(retType)) {
			const exposed = await findProperty(checker, retType, 'exposeProxy');
			return exposed && await checker.getNonNullableType(exposed);
		}
		return retType;
	}

	for (const sig of await componentType.getCallSignatures()) {
		const exposeParam = (await sig.getParameters())[2];
		if (exposeParam) {
			// the parameter is optional: under `strictNullChecks` its type is a union with `undefined`
			const exposeType = await checker.getNonNullableType(await checker.getTypeOfSymbol(exposeParam));
			for (const callSig of await exposeType.getCallSignatures()) {
				const [param] = await callSig.getParameters();
				if (param) {
					return await checker.getTypeOfSymbol(param);
				}
			}
		}
	}
}

// The instance of a Vapor component is Vue's class `VaporComponentInstance`, which has its slots and emit as `slots`
// and `emit`, and what it exposes as `exposeProxy`.
async function isVaporInstance(type: Type) {
	return (await type.getSymbol())?.name === 'VaporComponentInstance';
}

async function findProperty(
	checker: Checker,
	type: Type,
	property: string,
): Promise<Type | undefined> {
	const symbol = await type.getProperty(property);
	if (symbol) {
		return await checker.getTypeOfSymbol(symbol);
	}
	if (type.isUnionType() || type.isIntersectionType()) {
		for (const sub of await type.getTypes() ?? []) {
			const found = await findProperty(checker, sub, property);
			if (found) {
				return found;
			}
		}
	}
}
