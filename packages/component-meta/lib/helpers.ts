import type * as ts from 'typescript';

export function inferComponentType(
	componentType: ts.Type,
) {
	const constructSignatures = componentType.getConstructSignatures();
	const callSignatures = componentType.getCallSignatures();

	for (const _sig of constructSignatures) {
		return 1;
	}

	for (const _sig of callSignatures) {
		return 2;
	}
}

export function inferComponentProps(
	typeChecker: ts.TypeChecker,
	componentType: ts.Type,
): ts.Type | undefined {
	const constructSignatures = componentType.getConstructSignatures();
	const callSignatures = componentType.getCallSignatures();

	for (const sig of constructSignatures) {
		const retType = sig.getReturnType();
		const props = findProperty(typeChecker, retType, '$props');
		if (props) {
			return props;
		}
	}

	for (const sig of callSignatures) {
		if (sig.parameters.length > 0) {
			const props = sig.parameters[0];
			if (props) {
				return typeChecker.getTypeOfSymbol(props);
			}
		}
	}
}

/**
 * The properties of the type of the props. TypeScript gives a union, `{ kind: 'link'; href: string } | { kind: 'button' }`,
 * only those that all its members have. The component has the other ones, too, and a tag can leave them out.
 */
export function getPropsProperties(
	ts: typeof import('typescript'),
	typeChecker: ts.TypeChecker,
	propsType: ts.Type,
): { property: ts.Symbol; optional: boolean }[] {
	// with a member that is no object, as in `(value?: string[]) => void`, this is the parameter of a function that is no component
	if (!propsType.isUnion() || !propsType.types.every(type => type.flags & ts.TypeFlags.StructuredOrInstantiable)) {
		return propsType.getProperties().map(property => ({ property, optional: false }));
	}
	const declaringTypes = new Map<ts.__String, ts.Type[]>();
	for (const type of propsType.types) {
		for (const { escapedName } of type.getProperties()) {
			declaringTypes.set(escapedName, [...declaringTypes.get(escapedName) ?? [], type]);
		}
	}
	// `getProperty` does not find a property that is named by a symbol, and a union does not have the private ones of its members
	return [...declaringTypes].flatMap(([name, types]) =>
		getUnionType(typeChecker, types).getProperties()
			.filter(property => property.escapedName === name)
			.map(property => ({ property, optional: types.length < propsType.types.length }))
	);
}

// `getUnionType` is not in the public types of TypeScript
export function getUnionType(typeChecker: ts.TypeChecker, types: ts.Type[]) {
	return (typeChecker as ts.TypeChecker & { getUnionType(types: ts.Type[]): ts.Type }).getUnionType(types);
}

export function inferComponentSlots(
	typeChecker: ts.TypeChecker,
	componentType: ts.Type,
): ts.Type | undefined {
	const constructSignatures = componentType.getConstructSignatures();
	const callSignatures = componentType.getCallSignatures();

	for (const sig of constructSignatures) {
		const retType = sig.getReturnType();
		const slots = findProperty(typeChecker, retType, isVaporInstance(retType) ? 'slots' : '$slots');
		if (slots) {
			return slots;
		}
	}

	for (const sig of callSignatures) {
		// a generic component of a Vue file: its context parameter has every slot optional, as Vue passes them, and the
		// slots it declares are in the context that its call returns
		const ctx = findProperty(typeChecker, sig.getReturnType(), '__ctx');
		const declared = ctx && findProperty(typeChecker, typeChecker.getNonNullableType(ctx), 'slots');
		if (declared) {
			return declared;
		}
		if (sig.parameters.length > 1) {
			const ctxParam = sig.parameters[1];
			if (ctxParam) {
				const ctxType = typeChecker.getTypeOfSymbol(ctxParam);
				const slots = findProperty(typeChecker, ctxType, 'slots');
				if (slots) {
					return slots;
				}
			}
		}
	}
}

export function inferComponentEmit(
	typeChecker: ts.TypeChecker,
	componentType: ts.Type,
): ts.Type | undefined {
	const constructSignatures = componentType.getConstructSignatures();
	const callSignatures = componentType.getCallSignatures();

	for (const sig of constructSignatures) {
		const retType = sig.getReturnType();
		const emit = findProperty(typeChecker, retType, isVaporInstance(retType) ? 'emit' : '$emit');
		if (emit) {
			return emit;
		}
	}

	for (const sig of callSignatures) {
		if (sig.parameters.length > 1) {
			const ctxParam = sig.parameters[1];
			if (ctxParam) {
				const ctxType = typeChecker.getTypeOfSymbol(ctxParam);
				const emitType = findProperty(typeChecker, ctxType, 'emit');
				if (emitType) {
					return emitType;
				}
			}
		}
	}
}

/** The names of the events of a signature of `emit`, `(event: 'save', id: number) => void`. */
export function getEventNames(
	typeChecker: ts.TypeChecker,
	call: ts.Signature,
): string[] {
	const event = call.parameters[0] && typeChecker.getTypeOfSymbol(call.parameters[0]);
	// `emits: ['a', 'b']` puts all event names into one signature as a union
	return (event?.isUnion() ? event.types : event ? [event] : [])
		.map(type => (type as ts.StringLiteralType).value)
		.filter(name => name);
}

export function inferComponentExposed(
	typeChecker: ts.TypeChecker,
	componentType: ts.Type,
): ts.Type | undefined {
	const constructSignatures = componentType.getConstructSignatures();
	const callSignatures = componentType.getCallSignatures();

	for (const sig of constructSignatures) {
		const retType = sig.getReturnType();
		if (isVaporInstance(retType)) {
			const exposed = findProperty(typeChecker, retType, 'exposeProxy');
			return exposed && typeChecker.getNonNullableType(exposed);
		}
		return retType;
	}

	for (const sig of callSignatures) {
		if (sig.parameters.length > 2) {
			const exposeParam = sig.parameters[2];
			if (exposeParam) {
				const exposeType = typeChecker.getNonNullableType(typeChecker.getTypeOfSymbol(exposeParam));
				const callSignatures = exposeType.getCallSignatures();
				for (const callSig of callSignatures) {
					const params = callSig.getParameters();
					if (params.length > 0) {
						return typeChecker.getTypeOfSymbol(params[0]!);
					}
				}
			}
		}
	}
}

// The instance of a Vapor component is Vue's class `VaporComponentInstance`, which has its slots and emit as `slots`
// and `emit`, and what it exposes as `exposeProxy`.
function isVaporInstance(type: ts.Type) {
	return type.getSymbol()?.getName() === 'VaporComponentInstance';
}

function findProperty(
	typeChecker: ts.TypeChecker,
	type: ts.Type,
	property: string,
): ts.Type | undefined {
	const symbol = type.getProperty(property);
	if (symbol) {
		return typeChecker.getTypeOfSymbol(symbol);
	}
	if (type.isUnionOrIntersection()) {
		for (const sub of type.types) {
			const found = findProperty(typeChecker, sub, property);
			if (found) {
				return found;
			}
		}
	}
}
