import type { Node, StringLiteralLikeNode } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Checker, Signature, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import {
	getComponentOption,
	getComponentOptions,
	isVueFileExport,
	skipOuterExpressions,
} from './componentDeclaration.js';
import { inferComponentEmitsOption } from './inferComponentTypes.js';
import { findEmitsDeclaration } from './scriptSetup.js';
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
	const node = declaration && isVueFileExport(ts, declaration)
		? findEmitsDeclaration(ts, declaration.getSourceFile())
		: undefined;
	// The names of an array are string literal types, which no type links to the place that writes them: they are read
	// from the array itself, the argument of `defineEmits` or the `emits` option.
	const names = node ?? (declaration
		&& getComponentOption(ts, await getComponentOptions(ts, checker, declaration), 'emits'));
	const array = names && skipOuterExpressions(ts, names);
	if (array && ts.isArrayLiteralExpression(array)) {
		return array.elements.flatMap(element =>
			ts.isStringLiteralLikeNode(element) ? [{ names: [element.text], literal: element }] : []
		);
	}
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
