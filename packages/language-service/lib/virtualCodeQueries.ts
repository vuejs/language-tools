import type {
	EmbeddedDocument,
	LanguageServiceContext,
	SourceScript,
	TextDocument,
	VirtualCode,
} from '@volar/language-service';
import type * as CompilerDOM from '@vue/compiler-dom';
import { forEachElementNode, type IR, type IRStyle, type IRTemplate } from '@vue/content-mapper';
import { getElementTagOffsets } from '@vue/content-mapper/lib/template/elementTag.js';
import type { URI } from 'vscode-uri';
import type { TextEdit } from './requests.js';
import { embeddedCodeIds, type VueVirtualCode } from './virtualCode/index.js';

/**
 * Places the TypeScript import edits for an SFC whose script has no content: the position TypeScript
 * picks maps to nothing in the SFC, so the imports go into a new `<script setup>` or the empty block.
 */
export function placeScriptImportEdits(root: VueVirtualCode, edits: readonly TextEdit[] | null | undefined) {
	if (!edits?.length) {
		return edits;
	}
	const imports = edits.map(edit => edit.newText.trim()).filter(Boolean).join('\n');
	const block = getWrittenScript(root.ir);
	if (!block) {
		return [{ pos: 0, end: 0, newText: `<script setup lang="ts">\n${imports}\n</script>\n\n` }];
	}
	if (!block.content.trim()) {
		const pos = block.offset;
		return [{ pos, end: pos, newText: `\n${imports}${/^\r?\n/.test(block.content) ? '' : '\n'}` }];
	}
	return edits;
}

/**
 * The script to add imports for the template to: `<script setup>` if the file has one, also one that is dropped as it is
 * empty, which the import makes a part of the component.
 */
export function getImportScript(ir: IR) {
	return ir.scriptSetup ?? ir.droppedScripts.find(script => script.setup) ?? ir.script;
}

/**
 * The script element that the file has, to add imports to; the IR fills in an empty `scriptSetup` that is not an
 * element for a file without script.
 */
export function getWrittenScript(ir: IR) {
	const block = getImportScript(ir);
	return block?.element ? block : undefined;
}

/** A document that a service plugin is asked about, and what the Vue file is in the version that it belongs to. */
export interface VueEmbeddedCode {
	embedded: EmbeddedDocument;
	script: SourceScript;
	/** The embedded code that the document shows; none if it is the file itself. */
	code: VirtualCode | undefined;
	root: VueVirtualCode;
}

/**
 * Give it the document that the plugin is asked about: then the answer is for the version of the file that the request began with,
 * also after an edit. For a URI, as in the data of an item to resolve, it is the newest version.
 */
export function resolveEmbeddedCode(
	context: LanguageServiceContext,
	document: TextDocument | URI,
): VueEmbeddedCode | undefined {
	const embedded = context.getEmbeddedDocument(document);
	const root = embedded?.script.generated?.root;
	return embedded && root && {
		embedded,
		script: embedded.script,
		code: embedded.code,
		root: root as VueVirtualCode,
	};
}

/** The expressions of the template and the styles, by the block scope and the block of `root` that they are in. */
export function* forEachScopeExpressions({ ir, scriptAnalysis }: VueVirtualCode) {
	const blocks = [ir.template, ...ir.styles];
	for (const { expressions, locals } of scriptAnalysis.getTemplateScope().blockScopes.values()) {
		for (const [{ name }, blockExpressions] of expressions) {
			const block = blocks.find(block => block?.name === name);
			if (block) {
				yield { block, expressions: blockExpressions, locals };
			}
		}
	}
}

/**
 * A link to a place in the source text of `script`. Volar.js would place one to an embedded document with the newest version of the
 * file.
 */
export function createSourceLink({ uri, document }: SourceScript, offset: number, length: number) {
	const start = document.positionAt(offset);
	const end = document.positionAt(offset + length);
	const fragment = `L${start.line + 1},${start.character + 1}-L${end.line + 1},${end.character + 1}`;
	return uri.with({ fragment }).toString();
}

/** Whether two texts of a file are the same up to `end`, so that an offset up to there is the same place in both. */
export function isSameUpTo(text: string, otherText: string, end: number) {
	return text === otherText || otherText.startsWith(text.slice(0, end));
}

/** The block whose expressions read the template scope that is the embedded code `id`: the template, or a style. */
export function getExpressionBlock(ir: IR, id: string | undefined) {
	return id === embeddedCodeIds.template ? ir.template : getStyle(ir, id);
}

/** The style that is the embedded code `id`. */
export function getStyle(ir: IR, id: string | undefined) {
	return ir.styles.find((_style, i) => id === embeddedCodeIds.stylePrefix + i);
}

/** The `v-bind()` of `style` whose expression holds `offset` of its content. */
export function getStyleBindingAt(style: IRStyle, offset: number) {
	return style.bindings.find(({ offset: start, text }) => start <= offset && offset <= start + text.length);
}

/** The component element whose tag name, in its start or end tag, `offset` in the template content touches, and the range of that name. */
export function getComponentTagAt(template: IRTemplate, offset: number) {
	if (!template.ast) {
		return;
	}
	for (const node of forEachElementNode(template.ast)) {
		// ElementTypes.COMPONENT
		if (node.tagType !== 1) {
			continue;
		}
		for (const start of getElementTagOffsets(node, template)) {
			if (offset >= start && offset <= start + node.tag.length) {
				return { element: node, start, end: start + node.tag.length };
			}
		}
	}
}

/** The listener with a static argument (`@foo`, `v-on:foo`) of a component tag whose argument holds `offset`. */
export function getComponentListenerAt(template: IRTemplate, offset: number) {
	if (!template.ast) {
		return;
	}
	for (const element of forEachElementNode(template.ast)) {
		// ElementTypes.COMPONENT
		if (element.tagType !== 1) {
			continue;
		}
		for (const prop of element.props) {
			// NodeTypes.DIRECTIVE, NodeTypes.SIMPLE_EXPRESSION
			if (prop.type === 7 && prop.name === 'on' && prop.arg?.type === 4 && prop.arg.isStatic) {
				const { source, start, end } = prop.arg.loc;
				if (offset >= start.offset && offset <= end.offset) {
					return { element, name: source, start: start.offset, end: end.offset };
				}
			}
		}
	}
}

/**
 * Whether `offset` in the content of `template` lies inside a start tag, an end tag or a comment, after its first
 * character: a range that starts there cuts it. A template that has no parse result, or an element whose content the
 * template compiler does not locate, answers yes.
 */
export function isInsideTemplateTag(template: IRTemplate, offset: number) {
	if (!template.ast) {
		return true;
	}
	for (const node of forEachMarkupNode(template.ast)) {
		const { loc } = node;
		if (offset <= loc.start.offset || offset >= loc.end.offset) {
			continue;
		}
		// NodeTypes.COMMENT
		if (node.type === 3) {
			return true;
		}
		const { innerLoc } = node;
		if (!innerLoc || offset < innerLoc.start.offset || offset > innerLoc.end.offset) {
			return true;
		}
	}
	return false;
}

function* forEachMarkupNode(
	node: CompilerDOM.RootNode | CompilerDOM.TemplateChildNode,
): Generator<CompilerDOM.ElementNode | CompilerDOM.CommentNode> {
	switch (node.type) {
		// NodeTypes.COMMENT
		case 3:
			yield node;
			break;
		// NodeTypes.ELEMENT
		case 1:
			yield node;
		// NodeTypes.ROOT, IF_BRANCH, FOR
		case 0:
		case 10:
		case 11:
			for (const child of node.children) {
				yield* forEachMarkupNode(child);
			}
			break;
		// NodeTypes.IF
		case 9:
			for (const branch of node.branches) {
				yield* forEachMarkupNode(branch);
			}
			break;
	}
}
