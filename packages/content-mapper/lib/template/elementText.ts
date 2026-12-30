import * as CompilerDOM from '@vue/compiler-dom';
import type { IRTemplate, TemplateText } from '../types.js';
import type { ScopePartOwner, TemplateBlockScopeOwner, TemplateNode } from './templateScope.js';

/** What the offsets of a block scope, or of a part of one, are from. */
export function getStart(owner: TemplateBlockScopeOwner | ScopePartOwner) {
	return 'loc' in owner ? owner.loc.start.offset : 0;
}

/**
 * The range of all of `node`: the location of a `v-if` chain and of neighboring interpolations is that of the first, and
 * the one of a `v-for` is that of the directive.
 */
export function getRange(node: TemplateNode) {
	const nodes = node.type === CompilerDOM.NodeTypes.IF
		? node.branches
		: node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION
		? node.children.filter(child => typeof child === 'object')
		: node.type === CompilerDOM.NodeTypes.FOR
		? node.children
		: undefined;
	return { start: (nodes?.[0] ?? node).loc.start.offset, end: (nodes?.at(-1) ?? node).loc.end.offset };
}

/** The text of `template` for what is made of the element of `node`, which reads its own: that of any other range throws. */
export class ElementText implements TemplateText {
	private range: { start: number; end: number } | undefined;

	constructor(private template: IRTemplate | undefined, private node: TemplateNode | undefined) {}

	get lang() {
		return this.template!.lang;
	}

	get content() {
		return this;
	}

	slice(start = 0, end = Infinity) {
		const range = this.range ??= this.node && getRange(this.node);
		if (!range || start < range.start || end > range.end) {
			throw new RangeError(`The code of an element reads the text of the template from ${start} to ${end}.`);
		}
		return this.template!.content.slice(start, end);
	}
}
