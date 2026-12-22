import * as CompilerDOM from '@vue/compiler-dom';
import type { TemplateCompiler, TemplateCompileResult } from '../types.js';
import { parseTemplate, resolveOptions } from './compileTemplate.js';
import { compileTemplateHTML } from './compileTemplateHTML.js';
import { keepsTokenEnd } from './tokenEnd.js';

/**
 * The results that `update` can take an edit into: compiled with the transforms of this compiler only, whose output
 * depends on the text of an expression only through the conditions `update` checks, and closing no tag that the
 * template ends in.
 */
const updatable = new WeakSet<TemplateCompileResult>();

/** The compiler of the `html` and `md` templates, which updates the AST in place for an edit inside an expression. */
export const htmlTemplateCompiler: TemplateCompiler = {
	compile(template, options) {
		const errors: CompilerDOM.CompilerError[] = [];
		const warnings: CompilerDOM.CompilerError[] = [];
		const resolvedOptions = resolveOptions({
			...options,
			onError: error => errors.push(error),
			onWarn: warning => warnings.push(warning),
		});
		const ast = parseTemplate(template, resolvedOptions);
		// #4583: the parser drops a tag that the template ends in, as while it is typed; closed, it is an element
		if (errors.some(error => error.code === CompilerDOM.ErrorCodes.EOF_IN_TAG)) {
			const end = template.length;
			// the `>` is at the end of the template, not after it, where the file has other text or none
			const pieces = [{ start: 0, end }, { start: end, end, text: '>' }];
			return { ast: compileTemplateHTML({ pieces }, template, options), addedSuffix: true };
		}
		CompilerDOM.transform(ast, resolvedOptions);
		// as the compiler does without an `onError`
		const onError = options.onError ?? ((error: CompilerDOM.CompilerError) => {
			throw error;
		});
		for (const error of errors) {
			onError(error);
		}
		for (const warning of warnings) {
			options.onWarn?.(warning);
		}
		const result = { ast, addedSuffix: false };
		if (!options.nodeTransforms?.length && !options.directiveTransforms && !options.prefixIdentifiers) {
			updatable.add(result);
		}
		return result;
	},

	update(oldResult, change) {
		if (!updatable.has(oldResult)) {
			return;
		}
		const { ast } = oldResult;
		const exp = findEditableExpression(ast, change);
		if (!exp) {
			return;
		}
		const { node, start, end, closer, trimmed } = exp;
		const text = ast.source;
		const inside = text.slice(start.offset, change.start) + change.newText + text.slice(change.end, end.offset);
		const content = trimmed ? inside.trim() : inside;
		if (
			!content.trim()
			// the parser decodes the entities of an expression, which the AST keeps no offsets of
			|| content.includes('&')
			|| !keepsTokenEnd(inside, closer, closer)
		) {
			return;
		}

		const newText = text.slice(0, change.start) + change.newText + text.slice(change.end);
		const newEnd = advance(start, inside);
		moveLocations(ast, {
			start: start.offset,
			end,
			lengthDiff: newEnd.offset - end.offset,
			lineDiff: newEnd.line - end.line,
			columnDiff: newEnd.column - end.column,
			newText,
		});
		const contentStart = advance(start, inside.slice(0, inside.indexOf(content)));
		Object.assign(node.loc.start, contentStart);
		Object.assign(node.loc.end, advance(contentStart, content));
		node.loc.source = content;
		node.content = content;
		ast.source = newText;
		return oldResult;
	},
};

interface EditableExpression {
	node: CompilerDOM.SimpleExpressionNode;
	/** The positions of the start and the end of the inside of the expression's token. */
	start: CompilerDOM.Position;
	end: CompilerDOM.Position;
	/** The text that ends the token. */
	closer: string;
	/** Whether the parser trims the whitespace of the inside for the expression. */
	trimmed: boolean;
}

/**
 * The expression whose text holds `change`, if an edit of its text leaves the rest of the AST as it is: the content of
 * an interpolation, or the value in quotes of a directive whose transforms read the value only for whether it is empty.
 * Excluded are `v-for`, whose value the parser splits into its own expressions, `v-model`, whose transform checks the
 * value for an assignable expression, and the `key` of a `v-if` branch, which the transform compares with the keys of
 * the other branches.
 */
function findEditableExpression(
	ast: CompilerDOM.RootNode,
	change: { start: number; end: number },
): EditableExpression | undefined {
	const text = ast.source;
	const holds = (loc: CompilerDOM.SourceLocation) => loc.start.offset <= change.start && change.end <= loc.end.offset;
	const quoted = (node: CompilerDOM.SimpleExpressionNode): EditableExpression | undefined => {
		const { start, end } = node.loc;
		const quote = text[end.offset];
		if ((quote === '"' || quote === `'`) && text[start.offset - 1] === quote && holds(node.loc)) {
			return { node, start: { ...start }, end: { ...end }, closer: quote, trimmed: false };
		}
	};
	const interpolation = (node: CompilerDOM.InterpolationNode): EditableExpression | undefined => {
		const { content, loc } = node;
		if (content.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			return;
		}
		const opener = text.slice(loc.start.offset, content.loc.start.offset).trimEnd();
		const closer = text.slice(content.loc.end.offset, loc.end.offset).trimStart();
		const start = advance(loc.start, opener);
		const end = advance(content.loc.end, text.slice(content.loc.end.offset, loc.end.offset - closer.length));
		if (start.offset <= change.start && change.end <= end.offset) {
			return { node: content, start, end, closer, trimmed: true };
		}
	};
	// the location of a `v-if` is that of its first branch, the location of a `v-for` that of its directive
	const holdsChild = (child: CompilerDOM.TemplateChildNode) =>
		child.type === CompilerDOM.NodeTypes.IF
			? child.branches.some(branch => holds(branch.loc))
			: child.type === CompilerDOM.NodeTypes.FOR
			? holds(child.children[0]!.loc)
			: holds(child.loc);
	let parent: CompilerDOM.ParentNode | CompilerDOM.IfBranchNode = ast;
	while (true) {
		const child: CompilerDOM.TemplateChildNode | undefined = parent.children.find(holdsChild);
		switch (child?.type) {
			case CompilerDOM.NodeTypes.ELEMENT: {
				const prop = child.props.find(prop => holds(prop.loc));
				if (!prop) {
					parent = child;
					break;
				}
				if (
					prop.type === CompilerDOM.NodeTypes.DIRECTIVE
					&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
					&& prop.name !== 'model'
					&& !(parent.type === CompilerDOM.NodeTypes.IF_BRANCH && parent.userKey === prop)
				) {
					return quoted(prop.exp);
				}
				return;
			}
			case CompilerDOM.NodeTypes.IF: {
				const branch: CompilerDOM.IfBranchNode = child.branches.find(branch => holds(branch.loc))!;
				if (branch.condition?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && holds(branch.condition.loc)) {
					return quoted(branch.condition);
				}
				parent = branch;
				break;
			}
			case CompilerDOM.NodeTypes.FOR:
				// the edit is in the element unless it is in `v-for`, whose value the parser splits
				if (holds(child.loc)) {
					return;
				}
				parent = child;
				break;
			case CompilerDOM.NodeTypes.INTERPOLATION:
				return interpolation(child);
			case CompilerDOM.NodeTypes.COMPOUND_EXPRESSION: {
				const part = child.children.find(part => typeof part === 'object' && holds(part.loc));
				return typeof part === 'object' && part.type === CompilerDOM.NodeTypes.INTERPOLATION
					? interpolation(part)
					: undefined;
			}
			default:
				return;
		}
	}
}

interface Move {
	/** The start and the end of the inside of the token that the edit is in, before it. */
	start: number;
	end: CompilerDOM.Position;
	lengthDiff: number;
	lineDiff: number;
	columnDiff: number;
	newText: string;
}

/**
 * Moves the locations of the nodes under `node` for an edit inside a token that holds no node but the expression
 * whose locations `update` sets: a location that holds the token gets its new source, a position at or after the
 * token's end moves. A node that ends before the token holds no location to change. Each location is moved once,
 * by the one node that owns it: an `v-if` branch shares the location of its element, a node of adjacent texts the
 * location of the first, a same-name shorthand `v-bind` the location of its argument as that of its value.
 */
function moveLocations(node: CompilerDOM.Node, move: Move) {
	switch (node.type) {
		case CompilerDOM.NodeTypes.ROOT: {
			const root = node as CompilerDOM.RootNode;
			moveLoc(root.loc, move);
			moveAll(root.children, move);
			break;
		}
		case CompilerDOM.NodeTypes.ELEMENT: {
			const element = node as CompilerDOM.ElementNode;
			if (element.loc.end.offset < move.start) {
				break;
			}
			moveLoc(element.loc, move);
			moveLoc(element.innerLoc!, move);
			moveAll(element.props, move);
			moveAll(element.children, move);
			break;
		}
		case CompilerDOM.NodeTypes.ATTRIBUTE: {
			const attribute = node as CompilerDOM.AttributeNode;
			if (attribute.loc.end.offset < move.start) {
				break;
			}
			moveLoc(attribute.loc, move);
			moveLoc(attribute.nameLoc, move);
			if (attribute.value) {
				moveLoc(attribute.value.loc, move);
			}
			break;
		}
		case CompilerDOM.NodeTypes.DIRECTIVE: {
			const directive = node as CompilerDOM.DirectiveNode;
			if (directive.loc.end.offset < move.start) {
				break;
			}
			moveLoc(directive.loc, move);
			if (directive.arg) {
				moveLocations(directive.arg, move);
			}
			if (directive.exp && directive.exp.loc !== directive.arg?.loc) {
				moveLocations(directive.exp, move);
			}
			moveAll(directive.modifiers, move);
			break;
		}
		case CompilerDOM.NodeTypes.IF: {
			const ifNode = node as CompilerDOM.IfNode;
			moveLoc(ifNode.loc, move);
			for (const branch of ifNode.branches) {
				// the element can have a `v-for` too, which lies between the branch and the element
				const children = branch.children.flatMap(child =>
					child.type === CompilerDOM.NodeTypes.FOR ? child.children : [child]
				);
				if (!children.some(child => child.loc === branch.loc)) {
					moveLoc(branch.loc, move);
				}
				if (branch.condition) {
					moveLocations(branch.condition, move);
				}
				moveAll(branch.children, move);
			}
			break;
		}
		case CompilerDOM.NodeTypes.FOR: {
			const forNode = node as CompilerDOM.ForNode;
			moveLoc(forNode.loc, move);
			const { source, value, key, index } = forNode.parseResult;
			for (const exp of [source, value, key, index]) {
				if (exp) {
					moveLocations(exp, move);
				}
			}
			moveAll(forNode.children, move);
			break;
		}
		case CompilerDOM.NodeTypes.INTERPOLATION: {
			const interpolation = node as CompilerDOM.InterpolationNode;
			if (interpolation.loc.end.offset < move.start) {
				break;
			}
			moveLoc(interpolation.loc, move);
			moveLocations(interpolation.content, move);
			break;
		}
		case CompilerDOM.NodeTypes.COMPOUND_EXPRESSION: {
			const compound = node as CompilerDOM.CompoundExpressionNode;
			const parts = compound.children.filter(part => typeof part === 'object') as CompilerDOM.Node[];
			if (!parts.some(part => part.loc === compound.loc)) {
				moveLoc(compound.loc, move);
			}
			moveAll(parts, move);
			break;
		}
		default:
			moveLoc(node.loc, move);
			break;
	}
}

function moveAll(nodes: readonly CompilerDOM.Node[], move: Move) {
	for (const node of nodes) {
		moveLocations(node, move);
	}
}

function moveLoc(loc: CompilerDOM.SourceLocation, move: Move) {
	if (loc.end.offset < move.start) {
		return;
	}
	if (loc.start.offset <= move.start && loc.end.offset >= move.end.offset) {
		loc.source = move.newText.slice(loc.start.offset, loc.end.offset + move.lengthDiff);
	}
	movePosition(loc.start, move);
	movePosition(loc.end, move);
}

function movePosition(position: CompilerDOM.Position, move: Move) {
	if (position.offset >= move.end.offset) {
		if (position.line === move.end.line) {
			position.column += move.columnDiff;
		}
		position.line += move.lineDiff;
		position.offset += move.lengthDiff;
	}
}

/** The position after `text` from `start`, as the parser counts lines and columns. */
function advance(start: CompilerDOM.Position, text: string): CompilerDOM.Position {
	let { offset, line, column } = start;
	for (let i = 0; i < text.length; i++) {
		offset++;
		if (text.charCodeAt(i) === 10) {
			line++;
			column = 1;
		}
		else {
			column++;
		}
	}
	return { offset, line, column };
}
