import * as CompilerDOM from '@vue/compiler-dom';
import { normalizeAttributeValue } from '../template/elements.js';
import type {
	IRAttr,
	VueFormatBlock,
	VueFormatDroppedScript,
	VueFormatResult,
	VueFormatScript,
	VueFormatScriptSetup,
} from '../types.js';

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
	const result: VueFormatResult = {
		comments: [],
		errors,
		template: undefined,
		script: undefined,
		scriptSetup: undefined,
		styles: [],
		customBlocks: [],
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
		// the parser throws on some input (`<div v-.a>`): the file has no blocks until it parses, as a template that the
		// template compiler throws on has no tree
		errors.push(error as CompilerDOM.CompilerError);
		return result;
	}
	let vapor = false;
	const emptyScripts: VueFormatScript[] = [];
	const emptyScriptSetups: VueFormatScriptSetup[] = [];
	let scriptSrc: CompilerDOM.AttributeNode | undefined;
	for (const node of ast.children) {
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			result.comments.push({ content: node.content, offset: node.loc.start.offset + '<!--'.length });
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
		const isEmpty = isDroppedEmptyBlock(node.tag, block, attrs);
		vapor ||= attrs.has('vapor') && (isEmpty || node.tag === 'template' || node.tag === 'script');
		switch (node.tag) {
			case 'template':
				if (result.template) {
					errors.push(createRepeatedBlockError(node, 'template'));
					break;
				}
				result.template = block;
				if (block.lang === 'html') {
					const insides: TokenInside[] = [];
					collectTokenInsides(node, source, insides);
					templateTokenInsides.set(result, insides);
				}
				break;
			case 'script': {
				const setup = attrs.has('setup') || attrs.has('vapor');
				if (setup) {
					const generic = attrs.get('generic');
					const scriptSetup: VueFormatScriptSetup = {
						...block,
						generic: generic ? parseAttr(generic) : undefined,
						vapor: attrs.has('vapor'),
					};
					if (isEmpty) {
						emptyScriptSetups.push(scriptSetup);
					}
					else if (result.scriptSetup) {
						errors.push(createRepeatedBlockError(node, 'script setup'));
					}
					else {
						result.scriptSetup = scriptSetup;
						const src = attrs.get('src');
						if (src?.value?.content) {
							errors.push(createSetupSrcError(
								src,
								'<script setup> cannot use the "src" attribute because its syntax will be ambiguous outside of the component.',
							));
						}
					}
				}
				else {
					const src = attrs.get('src');
					const script: VueFormatScript = { ...block, src: src && parseAttr(src) };
					if (isEmpty) {
						emptyScripts.push(script);
					}
					else if (result.script) {
						errors.push(createRepeatedBlockError(node, 'script'));
					}
					else {
						result.script = script;
						scriptSrc = src;
					}
				}
				break;
			}
			case 'style': {
				const src = attrs.get('src');
				// the component has no module of a block that is dropped
				const module = isEmpty ? undefined : attrs.get('module');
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
	result.vapor = vapor;
	// A component without a script is the one of an empty script, which is read in its place, so that code can be written
	// in it. Beside another script, an empty one is no part of the component: with an empty `<script setup>`, the template
	// does not see the bindings of `<script>`. A Vapor component is the exception, as it has to have a `<script setup>`.
	if (!result.scriptSetup && (!result.script || vapor)) {
		result.scriptSetup = emptyScriptSetups.pop();
	}
	if (!result.scriptSetup && !result.script) {
		result.script = emptyScripts.pop();
	}
	// The component is that of `<script setup>`: a `<script>` beside it is the one that it is without its `src`.
	if (result.scriptSetup && result.script?.src) {
		const script = { ...result.script, src: undefined };
		result.script = script;
		if (scriptSrc?.value?.content) {
			errors.push(createSetupSrcError(
				scriptSrc,
				'<script> cannot use the "src" attribute when <script setup> is also present because they must be processed together.',
			));
			if (!script.content.trim()) {
				result.script = undefined;
				emptyScripts.push(script);
			}
		}
	}
	result.droppedScripts = [
		...emptyScripts.map(script => toDroppedScript(script, false)),
		...emptyScriptSetups.map(scriptSetup => toDroppedScript(scriptSetup, true)),
	];
	return result;
}

function toDroppedScript({ content, offset, lang, element }: VueFormatBlock, setup: boolean): VueFormatDroppedScript {
	return { content, offset, lang, element, setup };
}

/** Whether `@vue/compiler-sfc` drops a block (its `ignoreEmpty`): one that holds only blanks and names no file. */
function isDroppedEmptyBlock(tag: string, block: VueFormatBlock, attrs: ReadonlyMap<string, unknown>) {
	return tag !== 'template' && !block.content.trim() && !attrs.has('src');
}

/** The error of `@vue/compiler-sfc`, which reads the first block of a kind, for another one, at its start tag. */
function createRepeatedBlockError(node: CompilerDOM.ElementNode, name: string): CompilerDOM.CompilerError {
	return Object.assign(new SyntaxError(`Single file component can contain only one <${name}> element`), {
		code: 'repeated-block',
		loc: { start: node.loc.start, end: node.innerLoc!.start, source: '' },
	});
}

/** The error of `@vue/compiler-sfc` for the `src` of a script in a file with `<script setup>`, at the attribute. */
function createSetupSrcError({ loc }: CompilerDOM.AttributeNode, message: string): CompilerDOM.CompilerError {
	return Object.assign(new SyntaxError(message), { code: 'script-setup-src', loc });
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
