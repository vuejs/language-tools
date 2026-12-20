import * as CompilerDOM from '@vue/compiler-dom';
import { compileTemplate } from '../template/compile';
import type { VueLanguagePlugin } from '../types';

interface Loc {
	start: { offset: number };
	end: { offset: number };
	source: string;
}
type Node =
	| CompilerDOM.RootNode
	| CompilerDOM.TemplateChildNode
	| CompilerDOM.ExpressionNode
	| CompilerDOM.AttributeNode
	| CompilerDOM.DirectiveNode;

const plugin: VueLanguagePlugin = () => {
	return {
		version: 2.2,

		compileSFCTemplate(lang, template, options) {
			if (lang === 'html' || lang === 'md') {
				const errors: CompilerDOM.CompilerError[] = [];
				const warnings: CompilerDOM.CompilerError[] = [];
				let ast = compileTemplate(template, {
					...options,
					onError: error => errors.push(error),
					onWarn: warning => warnings.push(warning),
				});
				let addedSuffix = false;

				// #4583: the parser drops a tag that the template ends in, as while it is typed; closed, it is an element
				if (errors.some(error => error.code === CompilerDOM.ErrorCodes.EOF_IN_TAG)) {
					ast = compileTemplate(template + '>', options);
					addedSuffix = true;
				}
				else {
					// as the compiler does without an `onError`
					const onError = options.onError ?? ((error: CompilerDOM.CompilerError) => {
						throw error;
					});
					errors.forEach(onError);
					warnings.forEach(warning => options.onWarn?.(warning));
				}

				return {
					ast,
					code: '',
					preamble: '',
					__addedSuffix: addedSuffix,
				};
			}
		},

		updateSFCTemplate(oldResult, change) {
			// whether the template still ends inside a tag is known from a parse
			// @ts-expect-error
			if (oldResult.__addedSuffix) {
				return undefined;
			}

			const lengthDiff = change.newText.length - (change.end - change.start);
			let hitNodes: Node[] = [];

			if (tryUpdateNode(oldResult.ast) && hitNodes.length) {
				hitNodes = hitNodes.sort((a, b) => a.loc.source.length - b.loc.source.length);
				const hitNode = hitNodes[0]!;
				if (hitNode.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					return oldResult;
				}
			}

			function tryUpdateNode(node: Node) {
				if (withinChangeRange(node.loc)) {
					hitNodes.push(node);
				}

				if (tryUpdateNodeLoc(node.loc)) {
					if (node.type === CompilerDOM.NodeTypes.ROOT) {
						for (const child of node.children) {
							if (!tryUpdateNode(child)) {
								return false;
							}
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.ELEMENT) {
						if (withinChangeRange(node.loc)) {
							// if not self closing, should not hit tag name
							const start = node.loc.start.offset + 2;
							const end = node.loc.start.offset + node.loc.source.lastIndexOf('</');
							if (!withinChangeRange({ start: { offset: start }, end: { offset: end }, source: '' })) {
								return false;
							}
						}
						if (!tryUpdateNodeLoc(node.innerLoc!)) {
							return false;
						}
						for (const prop of node.props) {
							if (!tryUpdateNode(prop)) {
								return false;
							}
						}
						for (const child of node.children) {
							if (!tryUpdateNode(child)) {
								return false;
							}
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
						if (node.value && !tryUpdateNode(node.value)) {
							return false;
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.DIRECTIVE) {
						if (node.arg && withinChangeRange(node.arg.loc) && node.name === 'slot') {
							return false;
						}
						if (node.exp && withinChangeRange(node.exp.loc) && node.name === 'for') { // #2266
							return false;
						}
						if (node.arg && !tryUpdateNode(node.arg)) {
							return false;
						}
						if (node.exp && !tryUpdateNode(node.exp)) {
							return false;
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION) {
						for (const childNode of node.children) {
							if (typeof childNode === 'object') {
								if (!tryUpdateNode(childNode)) {
									return false;
								}
							}
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.IF) {
						for (const branch of node.branches) {
							if (branch.condition && !tryUpdateNode(branch.condition)) {
								return false;
							}
							for (const child of branch.children) {
								if (!tryUpdateNode(child)) {
									return false;
								}
							}
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.FOR) {
						for (
							const child of [
								node.parseResult.source,
								node.parseResult.value,
								node.parseResult.key,
								node.parseResult.index,
							]
						) {
							if (child) {
								if (!tryUpdateNode(child)) {
									return false;
								}
								if (child.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
									const content = child.content.trim();
									if (content.startsWith('(') || content.endsWith(')')) {
										return false;
									}
								}
							}
						}
						for (const child of node.children) {
							if (!tryUpdateNode(child)) {
								return false;
							}
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.INTERPOLATION) {
						if (!tryUpdateNode(node.content)) {
							return false;
						}
						if (node.content.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
							const { content } = node.content;
							if (content.includes('{{') || content.includes('}}')) {
								return false;
							}
						}
					}
					else if (node.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
						if (withinChangeRange(node.loc)) { // TODO: review this (slot name?)
							if (node.isStatic) {
								return false;
							}
							else if (!node.loc.source || node.loc.source.includes('&')) {
								// :class="..." -> :class=""
								// a character reference is decoded by the compiler
								return false;
							}
							else {
								node.content = node.loc.source;
							}
						}
					}

					return true;
				}

				return false;
			}
			function tryUpdateNodeLoc(loc: Loc) {
				delete (loc as any).__endOffset;

				if (withinChangeRange(loc)) {
					loc.source = loc.source.slice(0, change.start - loc.start.offset)
						+ change.newText
						+ loc.source.slice(change.end - loc.start.offset);
					(loc as any).__endOffset = loc.end.offset;
					loc.end.offset += lengthDiff;
					return true;
				}
				else if (change.end <= loc.start.offset) {
					(loc as any).__endOffset = loc.end.offset;
					loc.start.offset += lengthDiff;
					loc.end.offset += lengthDiff;
					return true;
				}
				else if (change.start >= loc.end.offset) {
					return true; // no need update
				}

				return false;
			}
			function withinChangeRange(loc: Loc) {
				const originalLocEnd = (loc as any).__endOffset ?? loc.end.offset;
				return change.start >= loc.start.offset && change.end <= originalLocEnd;
			}
		},
	};
};

export default plugin;
