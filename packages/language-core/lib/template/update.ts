import {
	advancePositionWithClone,
	type AttributeNode,
	type CompilerOptions,
	type DirectiveNode,
	type ElementNode,
	type ExpressionNode,
	type InterpolationNode,
	NodeTypes,
	type Position,
	type RootNode,
	type SimpleExpressionNode,
	type SourceLocation,
	type TemplateChildNode,
} from '@vue/compiler-dom';

export interface TemplateChange {
	start: number;
	end: number;
	newText: string;
}

type ChildNode = TemplateChildNode | ExpressionNode;

/** Whether no option changes what `compileTemplate` makes of the text of an expression. */
export function isUpdatable({ delimiters, directiveTransforms, nodeTransforms, prefixIdentifiers }: CompilerOptions) {
	return !delimiters && !directiveTransforms && !nodeTransforms?.length && !prefixIdentifiers;
}

/**
 * Changes the tree that `compileTemplate` gave for a text into the one that it gives after an edit of the text. It does so for
 * an edit inside of one expression that the parser still ends at the same place. For any other it returns `false` and leaves
 * the tree as it is.
 *
 * It has to know what `compileTemplate` makes of an expression: an edit whose effect is not known to be only the text of the
 * expression and the positions after it is not taken.
 */
export function updateTemplate(ast: RootNode, change: TemplateChange): boolean {
	const found = findExpression(ast.children, change);
	if (!found) {
		return false;
	}
	const { exp, owner } = found;
	const lengthDiff = change.newText.length - (change.end - change.start);
	const source = ast.source.slice(0, change.start) + change.newText + ast.source.slice(change.end);
	const { start, end } = exp.loc;
	const content = source.slice(start.offset, end.offset + lengthDiff);
	if (
		!content.trim()
		// Decoded by the parser if it is a character reference
		|| /&[#\w]/.test(content)
		|| !(owner?.type === NodeTypes.INTERPOLATION
			? endsInterpolation(owner, content, source, lengthDiff)
			: endsAttributeValue(exp, content, ast.source))
	) {
		return false;
	}

	moveNodes(
		ast,
		source,
		change,
		advancePositionWithClone(start, exp.loc.source, change.end - start.offset),
		advancePositionWithClone(start, content, change.start + change.newText.length - start.offset),
	);
	ast.source = source;
	exp.content = content;
	return true;
}

/** The expression that the change is in, if the rest of the tree does not depend on its text. */
function findExpression(
	nodes: readonly (ChildNode | string | symbol)[],
	change: TemplateChange,
): { exp: SimpleExpressionNode; owner?: InterpolationNode } | undefined {
	for (const node of nodes) {
		if (typeof node !== 'object') {
			continue;
		}
		if (node.type === NodeTypes.INTERPOLATION) {
			if (isIn(node.content)) {
				return { exp: node.content, owner: node };
			}
		}
		else if (node.type === NodeTypes.ELEMENT) {
			if (!contains(node.loc, change)) {
				continue;
			}
			for (const prop of node.props) {
				if (prop.type === NodeTypes.DIRECTIVE && isIn(prop.exp)) {
					return isTextReported(prop) ? undefined : { exp: prop.exp };
				}
			}
			return findExpression(node.children, change);
		}
		else if (node.type === NodeTypes.IF) {
			for (const { condition, children } of node.branches) {
				if (isIn(condition)) {
					return { exp: condition };
				}
				const found = findExpression(children, change);
				if (found) {
					return found;
				}
			}
		}
		// An edit in `v-for` itself may give other aliases
		else if (node.type === NodeTypes.FOR || node.type === NodeTypes.COMPOUND_EXPRESSION) {
			const found = findExpression(node.children, change);
			if (found) {
				return found;
			}
		}
	}

	function isIn(exp: ExpressionNode | undefined): exp is SimpleExpressionNode {
		return exp?.type === NodeTypes.SIMPLE_EXPRESSION && contains(exp.loc, change);
	}
}

/** Whether the compiler has an error for some texts of the expression: `v-model="a + b"`, the same `:key` in two branches. */
function isTextReported({ name, arg }: DirectiveNode) {
	return name === 'model'
		|| name === 'bind' && arg?.type === NodeTypes.SIMPLE_EXPRESSION && arg.content === 'key';
}

function endsInterpolation({ loc }: InterpolationNode, content: string, source: string, lengthDiff: number) {
	return content === content.trim()
		&& source.indexOf('}}', loc.start.offset + 2) === loc.end.offset + lengthDiff - 2;
}

function endsAttributeValue({ loc }: SimpleExpressionNode, content: string, oldSource: string) {
	const quote = oldSource[loc.start.offset - 1]!;
	return (quote === '"' || quote === `'`) && !content.includes(quote);
}

function contains(loc: SourceLocation, change: TemplateChange) {
	return change.start >= loc.start.offset && change.end <= loc.end.offset;
}

/** Moves what comes after the change, which ended at `oldEnd` and ends at `newEnd` now, and gives what is around it the new text. */
function moveNodes(ast: RootNode, source: string, change: TemplateChange, oldEnd: Position, newEnd: Position) {
	// Some nodes share one location object, as the expression and the argument of `:foo` do
	const moved = new Set<SourceLocation>();
	moveLoc(ast.loc);
	ast.children.forEach(moveNode);

	function moveNode(node: ChildNode | string | symbol) {
		if (typeof node !== 'object') {
			return;
		}
		if (node.type === NodeTypes.ELEMENT) {
			if (node.loc.end.offset > change.start) {
				moveElement(node);
			}
			return;
		}
		moveLoc(node.loc);
		if (node.type === NodeTypes.INTERPOLATION) {
			moveLoc(node.content.loc);
		}
		else if (node.type === NodeTypes.COMPOUND_EXPRESSION) {
			node.children.forEach(moveNode);
		}
		else if (node.type === NodeTypes.IF) {
			for (const { condition, children } of node.branches) {
				moveLoc(condition?.loc);
				children.forEach(moveNode);
			}
		}
		else if (node.type === NodeTypes.FOR) {
			const { source, value, key, index } = node.parseResult;
			moveLoc(source.loc);
			moveLoc(value?.loc);
			moveLoc(key?.loc);
			moveLoc(index?.loc);
			node.children.forEach(moveNode);
		}
	}

	function moveElement({ loc, innerLoc, props, children }: ElementNode) {
		moveLoc(loc);
		moveLoc(innerLoc);
		props.forEach(moveProp);
		children.forEach(moveNode);
	}

	function moveProp(prop: AttributeNode | DirectiveNode) {
		moveLoc(prop.loc);
		if (prop.type === NodeTypes.ATTRIBUTE) {
			moveLoc(prop.nameLoc);
			moveLoc(prop.value?.loc);
		}
		else {
			moveLoc(prop.arg?.loc);
			moveLoc(prop.exp?.loc);
			for (const { loc } of prop.modifiers) {
				moveLoc(loc);
			}
		}
	}

	function moveLoc(loc: SourceLocation | undefined) {
		if (!loc || loc.end.offset < change.end || moved.has(loc)) {
			return;
		}
		moved.add(loc);
		const isAfter = loc.start.offset > change.start;
		if (isAfter) {
			movePosition(loc.start);
		}
		movePosition(loc.end);
		if (!isAfter) {
			loc.source = source.slice(loc.start.offset, loc.end.offset);
		}
	}

	function movePosition(position: Position) {
		if (position.line === oldEnd.line) {
			position.column += newEnd.column - oldEnd.column;
		}
		position.line += newEnd.line - oldEnd.line;
		position.offset += newEnd.offset - oldEnd.offset;
	}
}
