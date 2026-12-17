import type { Node } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { Checker, Signature, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import { isVueFileExport } from './componentDeclaration.js';
import { inferComponentEmitsOption } from './inferComponentTypes.js';
import { findEmitsDeclaration } from './scriptSetup.js';
import type { TypeScript } from './types.js';

/** What a component declares events by: a call signature, or a property. */
export type DeclaredEvent =
	& { names: string[] }
	& ({ signature: Signature; property?: undefined } | { property: Symbol; signature?: undefined });

/**
 * The call signatures and the properties that a component declares its events by. `declaration` is the expression that
 * declares the component, when it is known.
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
