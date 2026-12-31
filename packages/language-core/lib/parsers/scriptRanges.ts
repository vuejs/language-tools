import type * as ts from 'typescript';
import type { TextRange, VueCompilerOptions } from '../types';
import { getNodeText, getStartEnd } from '../utils/shared';
import { isSatisfiesExpression } from '../utils/typeGuards';
import { getClosestMultiLineCommentRange, getPropertyName, getUnwrappedExpression, parseBindings } from './utils';

export interface ScriptRanges extends ReturnType<typeof parseScriptRanges> {}

export function parseScriptRanges(
	ts: typeof import('typescript'),
	sourceFile: ts.SourceFile,
	vueCompilerOptions: VueCompilerOptions,
) {
	let exportDefault:
		| TextRange & {
			expression: TextRange<ts.Expression>;
			isObjectLiteral: boolean;
			options?: {
				isObjectLiteral: boolean;
				expression: TextRange;
				/** Whether the user has an operator on the options that gives them no other type: `satisfies` or `as const`. */
				isChecked: boolean;
				/** Whether the user has a type assertion on the options: the export has that type. */
				isAsserted: boolean;
				args: TextRange<ts.ObjectLiteralExpression>;
				components: TextRange<ts.Expression> | undefined;
				directives: TextRange | undefined;
				name: TextRange<ts.StringLiteralLike> | undefined;
				inheritAttrs: string | undefined;
				expose: TextRange | undefined;
				/** The expressions that the options spread. */
				spreads: TextRange[];
				/** Whether the options have a `mixins` or an `extends` property, which may declare props. */
				hasMixins: boolean;
				/** Whether the options have a `props` property. */
				props: boolean;
				/** Whether the options have an `emits` property. */
				emits: boolean;
			};
			argument: TextRange | undefined;
		}
		| undefined;

	ts.forEachChild(sourceFile, child => {
		if (ts.isExportAssignment(child)) {
			exportDefault = {
				...getStartEnd(ts, child, sourceFile),
				expression: getStartEnd(ts, child.expression, sourceFile),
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
		bindings: parseBindings(ts, sourceFile, vueCompilerOptions.extensions),
		exportDefault,
	};
}

/** The argument of `defineComponent(options)`. */
function getDefineComponentArgument(
	ts: typeof import('typescript'),
	exp: ts.Expression,
	sourceFile: ts.SourceFile,
) {
	const call = getUnwrappedExpression(ts, exp);
	return ts.isCallExpression(call)
			&& ts.isIdentifier(call.expression)
			&& ts.idText(call.expression) === 'defineComponent'
			&& call.arguments.length
		? getStartEnd(ts, call.arguments[0]!, sourceFile)
		: undefined;
}

export function parseOptionsFromExtression(
	ts: typeof import('typescript'),
	exp: ts.Node,
	sourceFile: ts.SourceFile,
) {
	let obj: ts.ObjectLiteralExpression | undefined;

	// #1882
	const wrapped = exp;
	exp = getUnwrappedExpression(ts, exp);
	let isChecked = false;
	let isAsserted = false;
	for (let node = wrapped; node !== exp; node = (node as ts.ParenthesizedExpression).expression) {
		if (isSatisfiesExpression(ts, node) || ts.isAssertionExpression(node) && ts.isConstTypeReference(node.type)) {
			isChecked = true;
		}
		else if (ts.isAssertionExpression(node)) {
			isAsserted = true;
		}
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
		let nameOptionNode: ts.StringLiteralLike | undefined;
		let inheritAttrsOption: string | undefined;
		let exposeOptionNode: ts.Expression | undefined;
		const keys = new Set(obj.properties.map(({ name }) => name && getPropertyName(ts, name)));
		ts.forEachChild(obj, node => {
			if (ts.isPropertyAssignment(node)) {
				const name = getPropertyName(ts, node.name);
				if (name === 'components') {
					componentsOptionNode = node.initializer;
				}
				else if (name === 'directives') {
					directivesOptionNode = node.initializer;
				}
				else if (name === 'name') {
					const value = getUnwrappedExpression(ts, node.initializer);
					if (ts.isStringLiteralLike(value)) {
						nameOptionNode = value;
					}
				}
				else if (name === 'inheritAttrs') {
					inheritAttrsOption = getNodeText(ts, getUnwrappedExpression(ts, node.initializer), sourceFile);
				}
				else if (name === 'expose') {
					exposeOptionNode = node.initializer;
				}
			}
			else if (ts.isShorthandPropertyAssignment(node)) {
				const name = ts.idText(node.name);
				if (name === 'components') {
					componentsOptionNode = node.name;
				}
				else if (name === 'directives') {
					directivesOptionNode = node.name;
				}
			}
		});
		return {
			isObjectLiteral: ts.isObjectLiteralExpression(exp),
			expression: _getStartEnd(exp),
			isChecked,
			isAsserted,
			args: _getStartEnd(obj),
			argsNode: obj,
			components: componentsOptionNode ? _getStartEnd(componentsOptionNode) : undefined,
			componentsNode: componentsOptionNode,
			directives: directivesOptionNode ? _getStartEnd(directivesOptionNode) : undefined,
			name: nameOptionNode ? _getStartEnd(nameOptionNode) : undefined,
			nameNode: nameOptionNode,
			inheritAttrs: inheritAttrsOption,
			expose: exposeOptionNode ? _getStartEnd(exposeOptionNode) : undefined,
			// a spread may register components and directives, and declare props and events, that the syntax does not show
			spreads: obj.properties.filter(ts.isSpreadAssignment).map(({ expression }) => _getStartEnd(expression)),
			hasMixins: keys.has('mixins') || keys.has('extends'),
			props: keys.has('props'),
			emits: keys.has('emits'),
		};
	}

	function _getStartEnd<T extends ts.Node>(node: T): TextRange<T> {
		return getStartEnd(ts, node, sourceFile);
	}
}
