import type { Checker, Type } from 'typescript/async' with { 'resolution-mode': 'import' };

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
