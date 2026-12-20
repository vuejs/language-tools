import type { ElementNode, SourceLocation } from '@vue/compiler-dom';
import * as CompilerDOM from '@vue/compiler-dom';
import type {
	CompilerError,
	SFCBlock,
	SFCDescriptor,
	SFCParseResult,
	SFCScriptBlock,
	SFCStyleBlock,
	SFCTemplateBlock,
} from '@vue/compiler-sfc';
import { normalizeAttributeValue } from './shared';

declare module '@vue/compiler-sfc' {
	interface SFCDescriptor {
		comments: string[];
		vapor?: boolean;
	}
}

export function parse(source: string): SFCParseResult {
	const errors: CompilerError[] = [];
	const descriptor: SFCDescriptor = {
		filename: 'anonymous.vue',
		source,
		comments: [],
		template: null,
		script: null,
		scriptSetup: null,
		styles: [],
		customBlocks: [],
		cssVars: [],
		slotted: false,
		shouldForceReload: () => false,
	};
	let ast: CompilerDOM.RootNode;
	try {
		ast = CompilerDOM.parse(source, {
			// there are no components at SFC parsing level
			isNativeTag: () => true,
			// preserve all whitespaces
			isPreTag: () => true,
			parseMode: 'sfc',
			onError: e => {
				errors.push(e);
			},
			comments: true,
		});
	}
	catch (error) {
		// the parser throws on some input (`<div v-.a>`): the file cannot be parsed, as for the template compiler
		errors.push(error as CompilerError);
		return { descriptor, errors };
	}
	ast.children.forEach(node => {
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			descriptor.comments.push(node.content);
			return;
		}
		else if (node.type !== CompilerDOM.NodeTypes.ELEMENT) {
			return;
		}
		const block = createBlock(node, source);
		if (isIgnoredEmptyBlock(block)) {
			descriptor.vapor ||= !!block.attrs.vapor;
			return;
		}
		switch (node.tag) {
			case 'template':
				if (descriptor.template) {
					errors.push(createRepeatedBlockError(node, 'template'));
					break;
				}
				descriptor.template = block as SFCTemplateBlock;
				descriptor.vapor ||= !!block.attrs.vapor;
				break;
			case 'script':
				const scriptBlock = block as SFCScriptBlock;
				descriptor.vapor ||= !!scriptBlock.attrs.vapor;
				const isSetup = !!scriptBlock.setup;
				if (isSetup && !descriptor.scriptSetup) {
					descriptor.scriptSetup = scriptBlock;
					break;
				}
				if (!isSetup && !descriptor.script) {
					descriptor.script = scriptBlock;
					break;
				}
				errors.push(createRepeatedBlockError(node, isSetup ? 'script setup' : 'script'));
				break;
			case 'style':
				descriptor.styles.push(block as SFCStyleBlock);
				break;
			default:
				descriptor.customBlocks.push(block);
				break;
		}
	});

	return {
		descriptor,
		errors,
	};
}

/**
 * `@vue/compiler-sfc` drops a block other than `<template>` that holds only whitespace and has no `src`
 * (`ignoreEmpty`, on by default), so the compiled component does not have it.
 */
export function isIgnoredEmptyBlock(block: SFCBlock) {
	return block.type !== 'template' && !block.content.trim() && !('src' in block.attrs);
}

/** The error of `@vue/compiler-sfc`, which reads the first block of a kind, for another one, at its start tag. */
function createRepeatedBlockError(node: ElementNode, name: string): CompilerError {
	return Object.assign(new SyntaxError(`Single file component can contain only one <${name}> element`), {
		code: 'repeated-block',
		loc: { start: node.loc.start, end: node.innerLoc!.start, source: '' },
	});
}

function createBlock(node: ElementNode, source: string) {
	const type = node.tag;
	// the parser states where the content of a block starts, after its start tag; it ends with the last child, as the
	// parser leaves the end of `innerLoc` at its start in a block that the file ends before it is closed
	const start = node.innerLoc!.start;
	const end = node.children.at(-1)?.loc.end ?? { ...start };
	const content = source.slice(start.offset, end.offset);
	const loc: SourceLocation = {
		source: content,
		start,
		end,
	};
	const attrs: Record<string, any> = {};
	const block: SFCBlock = {
		type,
		content,
		loc,
		attrs,
	};
	node.props.forEach(p => {
		if (p.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
			attrs[p.name] = p.value ? p.value.content || true : true;
			if (p.name === 'lang') {
				block.lang = p.value?.content;
			}
			else if (p.name === 'src') {
				block.__src = parseAttr(p, node);
			}
			else if (isScriptBlock(block)) {
				if (p.name === 'vapor') {
					block.setup ??= attrs[p.name];
				}
				else if (p.name === 'setup') {
					block.setup = attrs[p.name];
				}
				else if (p.name === 'generic') {
					block.__generic = parseAttr(p, node);
				}
			}
			else if (isStyleBlock(block)) {
				if (p.name === 'scoped') {
					block.scoped = true;
				}
				else if (p.name === 'module') {
					const attr = parseAttr(p, node);
					// an empty name means the default `$style`, anchored to the attribute name
					block.__module = attr !== true && attr.text
						? attr
						: { text: '', offset: p.loc.start.offset - node.loc.start.offset };
				}
			}
		}
	});
	return block;
}

function isScriptBlock(block: SFCBlock): block is SFCScriptBlock {
	return block.type === 'script';
}

function isStyleBlock(block: SFCBlock): block is SFCStyleBlock {
	return block.type === 'style';
}

function parseAttr(p: CompilerDOM.AttributeNode, node: CompilerDOM.ElementNode) {
	if (!p.value) {
		return true;
	}
	const [content, offset] = normalizeAttributeValue(p.value);
	return {
		text: content,
		offset: offset - node.loc.start.offset,
	};
}
