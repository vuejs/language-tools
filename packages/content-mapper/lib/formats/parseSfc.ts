import * as CompilerDOM from '@vue/compiler-dom';
import { normalizeAttributeValue } from '../template/elements';
import type { IRAttr, VueFormatBlock, VueFormatResult } from '../types';

/**
 * The inside of a token of the content of a template block that Vue parses as HTML: an attribute value in quotes, or
 * the text between the delimiters of an interpolation.
 */
export interface TokenInside {
	start: number;
	end: number;
	/** The text that ends the token. */
	closer: string;
}

/** The insides of the tokens of the template block of a result of `parse`, in order. */
export const templateTokenInsides = new WeakMap<VueFormatResult, TokenInside[]>();

/** Reads the blocks of a Vue SFC. */
export function parse(source: string): VueFormatResult {
	const errors: CompilerDOM.CompilerError[] = [];
	const ast = CompilerDOM.parse(source, {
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
	const result: VueFormatResult = {
		comments: [],
		errors,
		template: undefined,
		script: undefined,
		scriptSetup: undefined,
		styles: [],
		customBlocks: [],
	};
	let templateVapor = false;
	let scriptSetupVapor = false;
	for (const node of ast.children) {
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			result.comments.push(node.content);
			continue;
		}
		else if (node.type !== CompilerDOM.NodeTypes.ELEMENT) {
			continue;
		}
		const block = createBlock(node, source);
		const attrs = new Map(
			node.props
				.filter(prop => prop.type === CompilerDOM.NodeTypes.ATTRIBUTE)
				.map(prop => [prop.name, prop]),
		);
		switch (node.tag) {
			case 'template':
				result.template = block;
				if (block.lang === 'html') {
					const insides: TokenInside[] = [];
					collectTokenInsides(node, source, insides);
					templateTokenInsides.set(result, insides);
				}
				templateVapor = attrs.has('vapor');
				break;
			case 'script': {
				const setup = attrs.has('setup') || attrs.has('vapor');
				if (setup && !result.scriptSetup) {
					scriptSetupVapor = attrs.has('vapor');
					const generic = attrs.get('generic');
					result.scriptSetup = {
						...block,
						generic: generic ? parseAttr(generic) : undefined,
						vapor: scriptSetupVapor,
					};
				}
				else if (!setup && !result.script) {
					const src = attrs.get('src');
					result.script = { ...block, src: src && parseAttr(src) };
				}
				break;
			}
			case 'style': {
				const src = attrs.get('src');
				const module = attrs.get('module');
				const moduleName = module && parseAttr(module);
				result.styles.push({
					...block,
					src: src && parseAttr(src),
					// an empty name means the default `$style`, anchored to the attribute name
					module: module && (moduleName !== true && moduleName?.text
						? moduleName
						: { text: '', offset: module.loc.start.offset }),
					scoped: attrs.has('scoped'),
				});
				break;
			}
			default:
				result.customBlocks.push({ ...block, type: node.tag });
				break;
		}
	}
	result.vapor = scriptSetupVapor || templateVapor;
	return result;
}

const defaultLangs: Record<string, string> = {
	template: 'html',
	script: 'js',
	style: 'css',
};

function createBlock(node: CompilerDOM.ElementNode, source: string): VueFormatBlock {
	// the parser states where the content of a block starts, after its start tag; it ends with the last child, as the
	// parser leaves the end of `innerLoc` at its start in a block that the file ends before it is closed
	const contentStart = node.innerLoc!.start.offset;
	const contentEnd = node.children.at(-1)?.loc.end.offset ?? contentStart;
	let lang: string | undefined;
	for (const prop of node.props) {
		if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE && prop.name === 'lang') {
			lang = prop.value?.content;
		}
	}
	return {
		content: source.slice(contentStart, contentEnd),
		offset: contentStart,
		lang: lang ?? defaultLangs[node.tag] ?? 'txt',
		element: { start: node.loc.start.offset, end: node.loc.end.offset },
	};
}

function collectTokenInsides(parent: CompilerDOM.ParentNode, source: string, insides: TokenInside[]) {
	for (const node of parent.children) {
		if (node.type === CompilerDOM.NodeTypes.INTERPOLATION) {
			insides.push({ start: node.loc.start.offset + 2, end: node.loc.end.offset - 2, closer: '}}' });
		}
		else if (node.type === CompilerDOM.NodeTypes.ELEMENT) {
			for (const prop of node.props) {
				// a value in quotes: the parser's location of an attribute value holds the quotes, of a directive value not
				const loc = prop.type === CompilerDOM.NodeTypes.ATTRIBUTE ? prop.value?.loc : prop.exp?.loc;
				if (!loc) {
					continue;
				}
				const [start, end] = prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
					? [loc.start.offset + 1, loc.end.offset - 1]
					: [loc.start.offset, loc.end.offset];
				const quote = source[end];
				if ((quote === '"' || quote === `'`) && source[start - 1] === quote && start <= end) {
					insides.push({ start, end, closer: quote });
				}
			}
			collectTokenInsides(node, source, insides);
		}
	}
}

function parseAttr(prop: CompilerDOM.AttributeNode): IRAttr {
	if (!prop.value) {
		return true;
	}
	const [text, offset] = normalizeAttributeValue(prop.value);
	return { text, offset };
}
