import type { Node, StringLiteralLikeNode } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Checker, Signature, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import { getComponentOption, getComponentOptions, isVueFileExport, resolveValue } from './componentDeclaration.js';
import { inferComponentEmitsOption } from './inferComponentTypes.js';
import { findEmitsDeclaration, hasModel } from './scriptSetup.js';
import type { TypeScript } from './types.js';

/** What a component declares events by: a call signature, a property, or a string of an array of event names. */
export type DeclaredEvent =
	& { names: string[] }
	& (
		| { signature: Signature; property?: undefined; literal?: undefined }
		| { property: Symbol; signature?: undefined; literal?: undefined }
		| { literal: StringLiteralLikeNode; signature?: undefined; property?: undefined }
	);

/**
 * The call signatures, the properties and the strings of an array that a component declares its events by.
 * `declaration` is the expression that declares the component, when it is known.
 */
export async function getDeclaredEvents(
	ts: TypeScript,
	checker: Checker,
	componentType: Type,
	declaration: Node | undefined,
): Promise<DeclaredEvent[]> {
	const vueFile = declaration && isVueFileExport(ts, declaration) ? declaration.getSourceFile() : undefined;
	const names = vueFile && findEmitsDeclaration(ts, vueFile)
		|| (declaration && !(vueFile && hasModel(ts, vueFile))
			? getComponentOption(ts, getComponentOptions(ts, declaration), 'emits')
			: undefined);
	// The names of an array are string literal types, which no type links to the place that writes them, or `string`: they
	// are read from the array itself, the argument of `defineEmits` or the `emits` option.
	const literals = names && await findArrayNames(ts, checker, names);
	if (literals) {
		return literals.map(literal => ({ names: [literal.text], literal }));
	}
	const type = names
		? await checker.getTypeAtLocation(names)
		: await inferComponentEmitsOption(ts, checker, componentType);
	// the members of an array of event names are those of `Array`
	if (!type || await checker.isArrayLikeType(type)) {
		return [];
	}
	const events = await Promise.all(
		(type.isUnionType() ? await type.getTypes() : [type]).map(async type => {
			const [signatures, properties] = await Promise.all([type.getCallSignatures(), type.getProperties()]);
			return [
				...await Promise.all(
					signatures.map(async signature => ({ names: await getEventNames(checker, signature), signature })),
				),
				...properties.map(property => ({ names: [property.name], property })),
			];
		}),
	);
	return events.flat();
}

/**
 * The strings of the array that `node` evaluates to, with those of the arrays that are spread into it; none where the
 * code does not show an array.
 */
async function findArrayNames(
	ts: TypeScript,
	checker: Checker,
	node: Node,
	seen = new Set<Node>(),
): Promise<StringLiteralLikeNode[] | undefined> {
	const array = await resolveValue(ts, checker, node);
	// an array that is spread into itself is an error of the user
	if (!ts.isArrayLiteralExpression(array) || seen.has(array)) {
		return;
	}
	seen.add(array);
	const names = await Promise.all(array.elements.map(async element => {
		if (ts.isSpreadElement(element)) {
			return await findArrayNames(ts, checker, element.expression, seen) ?? [];
		}
		const name = await resolveValue(ts, checker, element);
		return ts.isStringLiteralLikeNode(name) ? [name] : [];
	}));
	return names.flat();
}

/** The event names that a signature takes: `emits: ['a', 'b']` gives `(event: 'a' | 'b', ...args) => void`. */
export async function getEventNames(checker: Checker, signature: Signature): Promise<string[]> {
	const [nameSymbol] = await signature.getParameters();
	const nameType = nameSymbol && await checker.getTypeOfSymbol(nameSymbol);
	if (!nameType) {
		return [];
	}
	return (nameType.isUnionType() ? await nameType.getTypes() : [nameType])
		.flatMap(type => type.isStringLiteralType() && type.value ? [type.value] : []);
}
