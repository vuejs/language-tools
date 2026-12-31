import type {
	EmbeddedDocument,
	LanguageServiceContext,
	SourceScript,
	TextDocument,
	VirtualCode,
} from '@volar/language-service';
import type * as CompilerDOM from '@vue/compiler-dom';
import {
	forEachElementNode,
	type IR,
	type IRStyle,
	type IRTemplate,
	type ScopePart,
	type TemplateBlockScope,
	type TemplateExpression,
	type ts,
} from '@vue/content-mapper';
import { DecodedOffsets } from '@vue/content-mapper/lib/template/characterReferences.js';
import { getElementTagOffsets } from '@vue/content-mapper/lib/template/elementTag.js';
import type { URI } from 'vscode-uri';
import type { TextEdit } from './requests.js';
import { embeddedCodeIds, type VueVirtualCode } from './virtualCode/index.js';

/**
 * Places the TypeScript import edits for an SFC whose script has no content: the position TypeScript
 * picks maps to nothing in the SFC, so the imports go into a new `<script setup>` or the empty block.
 * If they import a component for a tag, `componentName`, it is also made one of the template.
 */
export function placeScriptImportEdits(
	root: VueVirtualCode,
	edits: readonly TextEdit[] | null | undefined,
	componentName?: string,
) {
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
	return componentName === undefined ? edits : [...edits, ...getRegistrationEdits(root, componentName)];
}

/** The edits that make `componentName`, which the script of `root` imports, a component of the template. `<script setup>` needs none. */
export function getRegistrationEdits(root: VueVirtualCode, componentName: string): TextEdit[] {
	const { script } = root.ir;
	const componentOptions = root.scriptAnalysis.getScriptRanges()?.exportDefault?.options;
	if (!script || !componentOptions || getImportScript(root.ir) !== script) {
		return [];
	}
	const { components, args } = componentOptions;
	const edit = !components
		? addObjectProperty(script.ast, args.node, `components: { ${componentName} }`)
		// a variable, for one, is left as it is
		: root.ts.isObjectLiteralExpression(components.node) && !hasProperty(components.node)
		? addObjectProperty(script.ast, components.node, componentName)
		: undefined;
	return edit
		? [{ pos: script.offset + edit.range.start, end: script.offset + edit.range.end, newText: edit.newText }]
		: [];

	function hasProperty({ properties }: ts.ObjectLiteralExpression) {
		return properties.some(property =>
			!root.ts.isSpreadAssignment(property) && property.name.getText(script!.ast) === componentName
		);
	}
}

/** Inserts a property after the last one of an object literal, on its own line if that property is. */
function addObjectProperty(ast: ts.SourceFile, node: ts.ObjectLiteralExpression, property: string) {
	const last = node.properties.at(-1);
	if (!last) {
		const pos = node.end - 1;
		return { range: { start: pos, end: pos }, newText: ` ${property} ` };
	}
	const start = last.getStart(ast);
	const lineBreak = ast.text.lastIndexOf('\n', start - 1);
	const indent = ast.text.slice(lineBreak + 1, start);
	return {
		range: { start: last.end, end: last.end },
		newText: lineBreak > node.getStart(ast) && !indent.trim()
			? `,\n${indent}${property}`
			: `, ${property}`,
	};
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

/** The block of the component whose script `document` is. */
export function resolveScriptBlock(context: LanguageServiceContext, document: TextDocument) {
	const info = resolveEmbeddedCode(context, document);
	const block = info?.code?.id === embeddedCodeIds.scriptRaw
		? info.root.ir.script
		: info?.code?.id === embeddedCodeIds.scriptSetupRaw
		? info.root.ir.scriptSetup
		: undefined;
	return info && block && { ts: info.root.ts, block };
}

interface ScopeExpression {
	/** The template or the style that the expression is in. */
	block: IRTemplate | IRStyle;
	expression: TemplateExpression;
	/** Where the code of the expression is in `block`. */
	offsets: DecodedOffsets;
	/** The names that the nearest block scope around the expression lists as its own. */
	scopeLocals: readonly string[];
}

/**
 * The expressions of the template and the styles of `root` whose code has a place there, by the block scope that they are
 * in. Another block scope can have the same source with other references: the body of a pug mixin is in the scope of each
 * of its calls.
 */
export function* forEachScopeExpression({ ir, scriptAnalysis }: VueVirtualCode): Generator<ScopeExpression> {
	const { placedParts, blockScopes, scopeParts } = scriptAnalysis.getTemplateScope();
	for (const [{ scope }, parts] of placedParts) {
		for (const { part, start } of parts) {
			yield* getExpressions(ir.template, scope, part, start);
		}
	}
	for (const [owner, scope] of blockScopes) {
		for (const analyzed of 'content' in owner || 'loc' in owner ? [] : owner) {
			// the style of this version, not the one that the analysis goes on with
			const style = ir.styles.find(style => style.name === analyzed.name);
			yield* getExpressions(style, scope, scopeParts.get(analyzed)!, 0);
		}
	}
}

function* getExpressions(
	block: IRTemplate | IRStyle | undefined,
	{ names }: TemplateBlockScope,
	{ expressions }: ScopePart,
	start: number,
): Generator<ScopeExpression> {
	for (const [offset, expression] of expressions) {
		if (block && expression.runs) {
			const offsets = new DecodedOffsets(expression.runs, start + offset);
			yield { block, expression, offsets, scopeLocals: names.locals };
		}
	}
}

/** A link to a place in the source text of `script`. */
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

/** Whether `offset` in the template content is in text, a comment or an attribute without a directive: no expression reads a name there. */
export function isInPlainText(
	node: CompilerDOM.RootNode | CompilerDOM.TemplateChildNode,
	offset: number,
): boolean {
	const holdsOffset = ({ loc }: CompilerDOM.Node) => loc.start.offset <= offset && offset <= loc.end.offset;
	switch (node.type) {
		case 2 satisfies CompilerDOM.NodeTypes.TEXT:
		case 3 satisfies CompilerDOM.NodeTypes.COMMENT:
			return holdsOffset(node);
		case 8 satisfies CompilerDOM.NodeTypes.COMPOUND_EXPRESSION:
			return node.children.some(child =>
				typeof child === 'object' && child.type === 2 satisfies CompilerDOM.NodeTypes.TEXT && holdsOffset(child)
			);
		case 9 satisfies CompilerDOM.NodeTypes.IF:
			return node.branches.some(branch => isInPlainText(branch, offset));
		case 1 satisfies CompilerDOM.NodeTypes.ELEMENT:
			if (node.props.some(prop => prop.type === 6 satisfies CompilerDOM.NodeTypes.ATTRIBUTE && holdsOffset(prop))) {
				return true;
			}
			return node.children.some(child => isInPlainText(child, offset));
		case 0 satisfies CompilerDOM.NodeTypes.ROOT:
		case 10 satisfies CompilerDOM.NodeTypes.IF_BRANCH:
		case 11 satisfies CompilerDOM.NodeTypes.FOR:
			return node.children.some(child => isInPlainText(child, offset));
	}
	return false;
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
