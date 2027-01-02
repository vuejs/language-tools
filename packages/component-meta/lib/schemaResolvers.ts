import * as core from '@vue/language-core';
import type * as ts from 'typescript';
import { getUnionType } from './helpers';
import { getNameText, isFunctionProp, resolveDefaultOptionExpression } from './scriptSetup';
import type { Declaration, EventMeta, ExposeMeta, PropertyMeta, PropertyMetaSchema, SlotMeta } from './types';

const publicPropsInterfaces = new Set([
	'PublicProps',
	'VNodeProps',
	// of a Vapor component
	'ReservedProps',
	'AllowedComponentProps',
	'ComponentCustomProps',
]);

export function createSchemaResolvers(
	ts: typeof import('typescript'),
	typeChecker: ts.TypeChecker,
	printer: ts.Printer,
	getSourceScript: (fileName: string) => core.SourceScript | undefined,
	options: import('./types').MetaCheckerSchemaOptions,
	deprecatedOptions: { noDeclarations: boolean; rawType: boolean },
) {
	const visited = new Set<ts.Type>();

	function shouldIgnore(subtype: ts.Type) {
		const name = getFullyQualifiedName(subtype);
		if (name === 'any') {
			return true;
		}

		if (visited.has(subtype)) {
			return true;
		}

		if (options === false) {
			return true;
		}

		if (typeof options === 'object') {
			for (const item of options.ignore ?? []) {
				if (typeof item === 'function') {
					const result = item(name, subtype, typeChecker);
					if (typeof result === 'boolean') {
						return result;
					}
				}
				else if (name === item) {
					return true;
				}
			}
		}

		return false;
	}

	function reducer(acc: any, cur: any) {
		// A property named `__proto__` would otherwise invoke the inherited setter.
		Object.defineProperty(acc, cur.name, {
			value: cur,
			enumerable: true,
			configurable: true,
			writable: true,
		});
		return acc;
	}

	function getJsDocTags(target: ts.Symbol | ts.Signature) {
		return target.getJsDocTags(typeChecker).map(tag => ({
			name: tag.name,
			text: tag.text !== undefined ? ts.displayPartsToString(tag.text) : undefined,
		}));
	}

	/**
	 * @param optional the property can be left out, though its declaration does not say so
	 */
	function resolveNestedProperties(propSymbol: ts.Symbol, optional = false): PropertyMeta {
		const propType = typeChecker.getTypeOfSymbol(propSymbol);
		const subtype = optional ? getUnionType(typeChecker, [propType, typeChecker.getUndefinedType()]) : propType;
		let schema: PropertyMetaSchema | undefined;
		let declarations: Declaration[] | undefined;
		let global = false;
		let _default: string | undefined;
		let required = !optional && !(propSymbol.flags & ts.SymbolFlags.Optional);

		for (const decl of propSymbol.declarations ?? []) {
			if (isPublicProp(decl)) {
				global = true;
			}
			if (ts.isPropertyAssignment(decl) && ts.isObjectLiteralExpression(decl.initializer)) {
				for (const option of decl.initializer.properties) {
					const key = option.name && getNameText(ts, option.name, decl.getSourceFile());
					if (key === 'default') {
						const defaultExp = resolveDefaultOptionExpression(ts, option, isFunctionProp(ts, subtype));
						if (defaultExp) {
							_default = printer.printNode(ts.EmitHint.Unspecified, defaultExp, decl.getSourceFile());
						}
					}
					else if (key === 'required' && ts.isPropertyAssignment(option)) {
						if (option.initializer.getText() === 'true') {
							required = true;
						}
					}
				}
			}
		}

		return {
			name: propSymbol.getName(),
			global,
			default: _default,
			description: ts.displayPartsToString(propSymbol.getDocumentationComment(typeChecker)),
			tags: getJsDocTags(propSymbol),
			required,
			type: getFullyQualifiedName(subtype),
			get schema() {
				return schema ??= resolveSchema(subtype);
			},
			get declarations() {
				if (deprecatedOptions.noDeclarations) {
					return [];
				}
				return this.getDeclarations();
			},
			get rawType() {
				if (deprecatedOptions.rawType) {
					return this.getTypeObject();
				}
			},
			getDeclarations() {
				return declarations ??= getDeclarations(propSymbol.declarations ?? []);
			},
			getTypeObject() {
				return subtype;
			},
		};
	}

	function isPublicProp(declaration: ts.Declaration): boolean {
		let parent = declaration.parent;
		while (parent) {
			if (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) {
				if (publicPropsInterfaces.has(parent.name.text)) {
					return true;
				}
				return false;
			}
			parent = parent.parent;
		}
		return false;
	}

	function resolveSlotProperties(prop: ts.Symbol): SlotMeta {
		const propType = typeChecker.getNonNullableType(typeChecker.getTypeOfSymbol(prop));
		const signatures = propType.getCallSignatures();
		const param = signatures[0]?.parameters[0];
		const paramType = param && typeChecker.getTypeOfSymbol(param);
		// the props of a slot written with a rest parameter, `(...args: [props: P]) => any`, are its first element
		const subtype = param?.valueDeclaration && ts.isParameter(param.valueDeclaration)
				&& param.valueDeclaration.dotDotDotToken
			? typeChecker.getTypeArguments(paramType as ts.TypeReference)[0] ?? typeChecker.getAnyType()
			: paramType ?? typeChecker.getAnyType();
		let schema: PropertyMetaSchema | undefined;
		let declarations: Declaration[] | undefined;

		return {
			name: prop.getName(),
			type: getFullyQualifiedName(subtype),
			description: ts.displayPartsToString(prop.getDocumentationComment(typeChecker)),
			tags: getJsDocTags(prop),
			get schema() {
				return schema ??= resolveSchema(subtype);
			},
			get declarations() {
				if (deprecatedOptions.noDeclarations) {
					return [];
				}
				return this.getDeclarations();
			},
			get rawType() {
				if (deprecatedOptions.rawType) {
					return this.getTypeObject();
				}
			},
			getDeclarations() {
				return declarations ??= getDeclarations(prop.declarations ?? []);
			},
			getTypeObject() {
				return subtype;
			},
		};
	}
	/**
	 * `{ focus }` has its docs on the function or variable that it names, unless it has docs of its own
	 */
	function getDocsSymbol(symbol: ts.Symbol): ts.Symbol {
		const declaration = symbol.declarations?.find(ts.isShorthandPropertyAssignment);
		if (!declaration || symbol.getDocumentationComment(typeChecker).length || getJsDocTags(symbol).length) {
			return symbol;
		}
		const value = typeChecker.getShorthandAssignmentValueSymbol(declaration);
		if (!value) {
			return symbol;
		}
		return value.flags & ts.SymbolFlags.Alias ? typeChecker.getAliasedSymbol(value) : value;
	}
	function resolveExposedProperties(expose: ts.Symbol): ExposeMeta {
		const subtype = typeChecker.getTypeOfSymbol(expose);
		let schema: PropertyMetaSchema | undefined;
		let declarations: Declaration[] | undefined;
		const docsSymbol = getDocsSymbol(expose);

		return {
			name: expose.getName(),
			type: getFullyQualifiedName(subtype),
			description: ts.displayPartsToString(docsSymbol.getDocumentationComment(typeChecker)),
			tags: getJsDocTags(docsSymbol),
			get schema() {
				return schema ??= resolveSchema(subtype);
			},
			get declarations() {
				if (deprecatedOptions.noDeclarations) {
					return [];
				}
				return this.getDeclarations();
			},
			get rawType() {
				if (deprecatedOptions.rawType) {
					return this.getTypeObject();
				}
			},
			getDeclarations() {
				return declarations ??= getDeclarations(expose.declarations ?? []);
			},
			getTypeObject() {
				return subtype;
			},
		};
	}
	/**
	 * @param declared everything that declares an event of that name
	 */
	function resolveEventSignature(
		call: ts.Signature,
		name: string,
		declared: (ts.Symbol | ts.Signature)[] = [],
	): EventMeta {
		// the signatures of a generic component are the declared ones; Vue computes any other from all of that name
		if (!declared.length || declared.some(d => isSignature(d) && d.declaration === call.declaration)) {
			declared = [call];
		}
		let schema: PropertyMetaSchema[] | undefined;
		let declarations: Declaration[] | undefined;
		let subtype: ts.Type | undefined;
		let symbol: ts.Symbol | undefined;
		let subtypeStr = '[]';

		if (call.parameters.length >= 2) {
			symbol = call.parameters[1]!;
			subtype = typeChecker.getTypeOfSymbol(symbol);
			if ((call.parameters[1]!.valueDeclaration as any)?.dotDotDotToken) {
				subtypeStr = getFullyQualifiedName(subtype);
			}
			else {
				subtypeStr = '[';
				for (let i = 1; i < call.parameters.length; i++) {
					subtypeStr += getFullyQualifiedName(typeChecker.getTypeOfSymbol(call.parameters[i]!))
						+ ', ';
				}
				subtypeStr = subtypeStr.slice(0, -2) + ']';
			}
		}

		return {
			name,
			description: [...new Set(declared.map(d => ts.displayPartsToString(d.getDocumentationComment(typeChecker))))]
				.filter(text => !!text)
				.join('\n'),
			tags: declared.flatMap(getJsDocTags),
			type: subtypeStr,
			signature: typeChecker.signatureToString(call),
			get schema() {
				return schema ??= resolveParametersSchema(call.parameters.slice(1));
			},
			get declarations() {
				if (deprecatedOptions.noDeclarations) {
					return [];
				}
				return this.getDeclarations();
			},
			get rawType() {
				if (deprecatedOptions.rawType) {
					return this.getTypeObject();
				}
			},
			getDeclarations() {
				return declarations ??= getDeclarations(
					declared.flatMap(d => (isSignature(d) ? d.declaration : d.declarations) ?? []),
				);
			},
			getTypeObject() {
				return subtype;
			},
		};
	}
	function isSignature(declared: ts.Symbol | ts.Signature): declared is ts.Signature {
		return 'parameters' in declared;
	}
	function resolveCallbackSchema(signature: ts.Signature): PropertyMetaSchema {
		let schema: PropertyMetaSchema[] | undefined;

		return {
			kind: 'event',
			type: typeChecker.signatureToString(signature),
			get schema() {
				return schema ??= signature.parameters.length ? resolveParametersSchema(signature.parameters) : undefined;
			},
		};
	}
	/**
	 * One entry per parameter; a rest parameter of a tuple or an array, `(...args: [a: A, b: B]) => void`, gives its
	 * elements. One of a union of tuples is an entry itself.
	 */
	function resolveParametersSchema(parameters: readonly ts.Symbol[]): PropertyMetaSchema[] {
		return parameters.flatMap(param => {
			const paramType = typeChecker.getTypeOfSymbol(param);
			return param.valueDeclaration && ts.isParameter(param.valueDeclaration)
					&& param.valueDeclaration.dotDotDotToken
					&& (typeChecker.isTupleType(paramType) || typeChecker.isArrayType(paramType))
				? typeChecker.getTypeArguments(paramType as ts.TypeReference).map(resolveSchema)
				: [resolveSchema(paramType)];
		});
	}
	function resolveSchema(subtype: ts.Type): PropertyMetaSchema {
		const type = getFullyQualifiedName(subtype);

		if (shouldIgnore(subtype)) {
			return type;
		}

		visited.add(subtype);

		if (subtype.isUnion()) {
			let schema: PropertyMetaSchema[] | undefined;
			return {
				kind: 'enum',
				type,
				get schema() {
					return schema ??= subtype.types.map(resolveSchema);
				},
			};
		}
		else if (typeChecker.isArrayLikeType(subtype)) {
			let schema: PropertyMetaSchema[] | undefined;
			return {
				kind: 'array',
				type,
				get schema() {
					return schema ??= typeChecker.getTypeArguments(subtype as ts.TypeReference).map(resolveSchema);
				},
			};
		}
		else if (
			subtype.getCallSignatures().length === 0
			&& (subtype.isClassOrInterface() || subtype.isIntersection() && !subtype.types.some(isPrimitive)
				|| (subtype as ts.ObjectType).objectFlags & ts.ObjectFlags.Anonymous)
		) {
			let schema: Record<string, PropertyMeta> | undefined;
			return {
				kind: 'object',
				type,
				get schema() {
					return schema ??= subtype.getProperties().map(prop => resolveNestedProperties(prop)).reduce(reducer, {});
				},
			};
		}
		else if (subtype.getCallSignatures().length === 1) {
			return resolveCallbackSchema(subtype.getCallSignatures()[0]!);
		}
		else if (subtype.flags & ts.TypeFlags.EnumLiteral && subtype.isLiteral()) {
			// enum members stringify to their qualified name (e.g. "MyEnum.Small"), which
			// hides the runtime value from consumers such as docs generators; expose the
			// value alongside, printed like any other literal
			const { value } = subtype;
			if (typeof value === 'string' || typeof value === 'number') {
				return {
					kind: 'literal',
					type,
					value: JSON.stringify(value),
				};
			}
		}

		return type;
	}
	// `string & {}` and branded types such as `string & { __brand: 'id' }` are primitives, not objects
	function isPrimitive(type: ts.Type) {
		return !!(type.flags & (
			ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.BooleanLike
			| ts.TypeFlags.ESSymbolLike
		));
	}
	function getFullyQualifiedName(type: ts.Type) {
		const str = typeChecker.typeToString(
			type,
			undefined,
			ts.TypeFormatFlags.UseFullyQualifiedType | ts.TypeFormatFlags.NoTruncation,
		);
		if (str.includes('import(')) {
			return str.replace(/import\(.*?\)\./g, '');
		}
		return str;
	}
	function getDeclarations(declaration: ts.Declaration[]) {
		return declaration.map(getDeclaration).filter(d => !!d);
	}
	function getDeclaration(declaration: ts.Declaration): Declaration | undefined {
		const fileName = declaration.getSourceFile().fileName;
		const sourceScript = getSourceScript(fileName);
		if (sourceScript?.generated) {
			const serviceScript = sourceScript.generated.languagePlugin.typescript?.getServiceScript(
				sourceScript.generated.root,
			);
			if (serviceScript) {
				const map = core.getMapper(sourceScript, serviceScript.code);
				for (const [start] of map.toSourceLocation(declaration.getStart())) {
					for (const [end] of map.toSourceLocation(declaration.getEnd())) {
						return {
							file: sourceScript.fileName,
							range: [start, end],
						};
					}
				}
			}
			return;
		}
		return {
			file: declaration.getSourceFile().fileName,
			range: [declaration.getStart(), declaration.getEnd()],
		};
	}

	return {
		getJsDocTags,
		resolveNestedProperties,
		resolveSlotProperties,
		resolveEventSignature,
		resolveExposedProperties,
		resolveSchema,
	};
}
