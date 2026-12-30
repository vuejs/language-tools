import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TextRange, TypeScript, VueCompilerOptions } from '../types.js';
import { getNodeText, getPropertyKey, getStartEnd, isFunctionLike, isStringLiteralLike } from '../typescript/nodes.js';
import { getClosestMultiLineCommentRange, getUnwrappedExpression, parseBindings } from './scriptBindings.js';

export interface ScriptRanges extends ReturnType<typeof parseScriptRanges> {}

export function parseScriptRanges(
	ts: TypeScript,
	sourceFile: ts.SourceFile,
	vueCompilerOptions: VueCompilerOptions,
) {
	let exportDefault:
		| TextRange & {
			/** The keywords `export default`. */
			keywords: { start: number; end: number };
			expression: TextRange<ts.Expression>;
			isObjectLiteral: boolean;
			options?: {
				isObjectLiteral: boolean;
				expression: TextRange;
				args: TextRange<ts.ObjectLiteralExpression>;
				components: TextRange<ts.Expression> | undefined;
				directives: TextRange<ts.Expression> | undefined;
				hasSpread: boolean;
				/** The expressions that the options spread. */
				spreads: TextRange<ts.Expression>[];
				name: TextRange<ts.StringLiteral | ts.NoSubstitutionTemplateLiteral> | undefined;
				inheritAttrs: string | undefined;
				/** The `expose` property, which the syntax tree shows. */
				expose: TextRange | undefined;
				/** Whether the options have a `mixins` or an `extends` property, which may declare props. */
				hasMixins: boolean;
				/** Whether the options have a `props` property. */
				props: boolean;
				/** Whether the options have an `emits` property: the component declares what it emits. */
				emits: boolean;
				/** The `slots` property, which declares the slots of the component. */
				slots: TextRange | undefined;
				/**
				 * Whether an option may render slots or read attributes where the template does not show it: `render`, a
				 * `setup` that takes the context, `mixins` or `extends`.
				 */
				readsBeyondTemplate: boolean;
				/** Whether the user has an operator of a type around the options: a type assertion, `satisfies` or `!`. */
				hasTypeOperator: boolean;
				/** Whether the export has another type than the expression of the options: a type assertion is on it. */
				retyped: boolean;
			};
			/** The argument of `defineComponent(options)`. */
			argument: TextRange<ts.Expression> | undefined;
		}
		| undefined;

	sourceFile.forEachChild(child => {
		if (ts.isExportAssignment(child)) {
			const statement = getStartEnd(child, sourceFile);
			exportDefault = {
				...statement,
				keywords: { start: statement.start, end: child.expression.pos },
				expression: getStartEnd(child.expression, sourceFile),
				isObjectLiteral: ts.isObjectLiteralExpression(child.expression),
				options: parseOptionsFromExtression(ts, child.expression, sourceFile),
				argument: getDefineComponentArgument(ts, child.expression, sourceFile),
			};
			const comment = getClosestMultiLineCommentRange(ts, child, [], sourceFile);
			if (comment) {
				exportDefault.start = comment.start;
			}
		}
	});

	return {
		bindings: parseBindings(ts, sourceFile),
		exportDefault,
		usesSlots: reads(ts, sourceFile, '$slots', vueCompilerOptions.composables.useSlots),
		usesAttrs: reads(ts, sourceFile, '$attrs', vueCompilerOptions.composables.useAttrs),
	};
}

/**
 * Whether the code reads what the component is given under a `$` name: the slots (`$slots`, or a `useSlots()` call)
 * or the attributes it does not declare (`$attrs`, or a `useAttrs()` call).
 */
function reads(ts: TypeScript, sourceFile: ts.SourceFile, dollarName: string, composables: string[]) {
	const visit = (node: ts.Node): boolean | undefined => {
		if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.name) && node.name.text === dollarName) {
			return true;
		}
		if (
			ts.isElementAccessExpression(node)
			&& isStringLiteralLike(ts, node.argumentExpression)
			&& node.argumentExpression.text === dollarName
		) {
			return true;
		}
		if (ts.isCallExpression(node)) {
			const name = ts.isIdentifier(node.expression) ? node.expression.text : getNodeText(node.expression, sourceFile);
			if (composables.includes(name)) {
				return true;
			}
		}
		return node.forEachChild(visit);
	};
	return !!sourceFile.forEachChild(visit);
}

/** Whether `node` gives its expression another type: a type assertion, but for `as const`, which is not to a type. */
export function isTypeAssertion(ts: TypeScript, node: ts.Node) {
	return ts.isAssertionExpression(node) && !ts.isConstTypeReference(node.type);
}

/** The argument of `defineComponent(options)`. */
function getDefineComponentArgument(ts: TypeScript, exp: ts.Expression, sourceFile: ts.SourceFile) {
	const call = getUnwrappedExpression(ts, exp);
	return ts.isCallExpression(call) && ts.isIdentifier(call.expression)
			&& (call.expression.text === 'defineComponent' || call.expression.text === 'defineVaporComponent')
			&& call.arguments.length
		? getStartEnd(call.arguments[0]!, sourceFile)
		: undefined;
}

export function parseOptionsFromExtression(
	ts: TypeScript,
	exp: ts.Node,
	sourceFile: ts.SourceFile,
) {
	let obj: ts.ObjectLiteralExpression | undefined;

	// #1882
	const wrapped = exp;
	exp = getUnwrappedExpression(ts, exp);
	let hasTypeOperator = false;
	let retyped = false;
	for (let node = wrapped; node !== exp; node = (node as ts.ParenthesizedExpression).expression) {
		// a cast of JSDoc is an assertion in the parentheses that it is on
		hasTypeOperator ||= !ts.isParenthesizedExpression(node);
		retyped ||= isTypeAssertion(ts, node);
	}

	if (ts.isObjectLiteralExpression(exp)) {
		obj = exp;
	}
	else if (ts.isCallExpression(exp) && exp.arguments.length) {
		const arg0 = exp.arguments[0]!;
		if (ts.isObjectLiteralExpression(arg0)) {
			obj = arg0;
		}
	}

	if (obj) {
		let componentsOptionNode: ts.Expression | undefined;
		let directivesOptionNode: ts.Expression | undefined;
		let nameOptionNode: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | undefined;
		let inheritAttrsOption: string | undefined;
		let exposeProperty: ts.Node | undefined;
		let slotsProperty: ts.Node | undefined;
		let readsBeyondTemplate = false;
		let props = false;
		let hasMixins = false;
		let emits = false;
		obj.forEachChild(node => {
			const name = ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)
					|| ts.isMethodDeclaration(node)
				? getPropertyKey(ts, node.name)
				: undefined;
			props ||= name === 'props';
			hasMixins ||= name === 'mixins' || name === 'extends';
			if (name === 'slots') {
				slotsProperty = node;
			}
			else if (name === 'emits') {
				emits = true;
			}
			else if (name === 'render' || name === 'mixins' || name === 'extends') {
				readsBeyondTemplate = true;
			}
			else if (name === 'setup') {
				const setup = ts.isPropertyAssignment(node) ? node.initializer : node;
				readsBeyondTemplate ||= !isFunctionLike(ts, setup) || setup.parameters.length > 1
					|| setup.parameters.some(param => !!param.dotDotDotToken);
			}
			if (ts.isPropertyAssignment(node)) {
				if (name === 'components') {
					componentsOptionNode = node.initializer;
				}
				else if (name === 'directives') {
					directivesOptionNode = node.initializer;
				}
				else if (name === 'name') {
					const value = getUnwrappedExpression(ts, node.initializer);
					if (isStringLiteralLike(ts, value)) {
						nameOptionNode = value;
					}
				}
				else if (name === 'inheritAttrs') {
					inheritAttrsOption = _getNodeText(getUnwrappedExpression(ts, node.initializer));
				}
				else if (name === 'expose') {
					exposeProperty = node;
				}
			}
			else if (ts.isShorthandPropertyAssignment(node) && ts.isIdentifier(node.name)) {
				if (name === 'components') {
					componentsOptionNode = node.name;
				}
				else if (name === 'directives') {
					directivesOptionNode = node.name;
				}
				else if (name === 'expose') {
					exposeProperty = node;
				}
			}
		});
		return {
			isObjectLiteral: ts.isObjectLiteralExpression(exp),
			expression: _getStartEnd(exp),
			args: _getStartEnd(obj),
			argsNode: obj,
			components: componentsOptionNode ? _getStartEnd(componentsOptionNode) : undefined,
			componentsNode: componentsOptionNode,
			directives: directivesOptionNode ? _getStartEnd(directivesOptionNode) : undefined,
			// a spread may register options that the syntax tree does not show
			hasSpread: obj.properties.some(property => ts.isSpreadAssignment(property)),
			spreads: obj.properties.filter(ts.isSpreadAssignment).map(({ expression }) => _getStartEnd(expression)),
			hasMixins,
			name: nameOptionNode ? _getStartEnd(nameOptionNode) : undefined,
			nameNode: nameOptionNode,
			inheritAttrs: inheritAttrsOption,
			expose: exposeProperty ? _getStartEnd(exposeProperty) : undefined,
			slots: slotsProperty ? _getStartEnd(slotsProperty) : undefined,
			readsBeyondTemplate,
			hasTypeOperator,
			retyped,
			props,
			emits,
		};
	}

	function _getStartEnd<T extends ts.Node>(node: T): TextRange<T> {
		return getStartEnd(node, sourceFile);
	}

	function _getNodeText(node: ts.Node) {
		return getNodeText(node, sourceFile);
	}
}
