import type { FoldingRange, LanguageServicePlugin, TextDocument } from '@volar/language-service';
import type { ts, TypeScript } from '@vue/content-mapper';
import { resolveScriptBlock } from '../virtualCodeQueries.js';

/**
 * The folds of the script blocks, where TypeScript has its own in a script. This goes when the TypeScript API has them.
 *
 * TypeScript cannot give them for the generated code: it leaves out a fold with generated code in it, as that of the
 * options of a component, and reads the imports of two blocks as one group.
 */
export function create(): LanguageServicePlugin {
	return {
		name: 'vue-script-folding',
		capabilities: {
			foldingRangeProvider: true,
		},
		create(context) {
			return {
				provideFoldingRanges(document) {
					const script = resolveScriptBlock(context, document);
					return script && getFolds(script.ts, script.block.ast, document);
				},
			};
		},
	};
}

type ListName = 'arguments' | 'clauses' | 'elements' | 'members' | 'parameters' | 'properties' | 'statements';
type Lists = { [name in ListName]?: ts.NodeArray<ts.Node> };

const regionRE = /^\/\/\s*#(end)?region/;

function getFolds(ts: TypeScript, ast: ts.SourceFile, document: TextDocument) {
	const { text, statements } = ast;
	/** What is not closed goes on to the line of the end tag, which is not in the block. */
	const textEnd = text.trimEnd().length;
	/** The outermost fold that starts at each line, which is the one that an editor shows, and the line of its end. */
	const folds = new Map<number, FoldingRange>();
	const ends = new Map<number, number>();
	const regions: number[] = [];
	const isImport = (node?: ts.Node) => !!node && (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node));

	let firstImport: ts.Node | undefined;
	for (const [index, statement] of statements.entries()) {
		firstImport = isImport(statement) ? firstImport ?? statement : undefined;
		if (firstImport && firstImport !== statement && !isImport(statements[index + 1])) {
			add(firstImport.getStart(ast), statement.end, 'imports');
		}
	}
	addComments(0);
	ast.forEachChild(visit);
	return [...folds.values()];

	function visit(node: ts.Node) {
		if (node.pos !== node.parent.pos && !ts.isJsxText(node)) {
			addComments(node.pos);
		}
		const { members, statements, clauses, elements, properties, arguments: args } = node as Lists;
		const { parameters } = node.parent as Lists;
		const list = members ?? statements ?? clauses ?? elements ?? properties ?? args;
		// `a => {}` has no bracket before its parameter
		const isOverLines = parameters && parameters.pos > node.parent.pos
			&& /[\r\n]/.test(text.slice(parameters.pos, parameters.end));
		if (ts.isBlock(node) && isOverLines) {
			add(parameters.pos, node.end);
		}
		else if (list && !ts.isJsxAttributes(node)) {
			add(list.pos, node.end);
		}
		else if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
			add(node.body.pos, node.end);
		}
		else if (
			ts.isJsxElement(node) || ts.isJsxFragment(node) || ts.isJsxSelfClosingElement(node)
			|| ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)
			|| ts.isParenthesizedExpression(node) || ts.isImportAttributes(node)
		) {
			add(node.getStart(ast), node.end);
		}
		node.forEachChild(visit);
		if (list) {
			// before the closing bracket
			addComments(list.end);
		}
	}

	/** Adds each block comment before the token at `pos`, the line comments that follow each other, and the regions. */
	function addComments(pos: number) {
		let firstLine: number | undefined;
		for (const { kind, pos: start, end } of ts.getLeadingCommentRanges(text, pos) ?? []) {
			const isLine = kind === ts.SyntaxKind.SingleLineCommentTrivia;
			const region = isLine && regionRE.exec(text.slice(start, end));
			firstLine = isLine && !region ? firstLine ?? start : undefined;
			add(firstLine ?? start, end, 'comment');
			if (region && !region[1]) {
				regions.push(start);
			}
			else if (region && regions.length) {
				add(regions.pop()!, end, 'region');
			}
		}
	}

	function add(start: number, end: number, kind?: string) {
		const startLine = document.positionAt(start).line;
		const { line } = document.positionAt(Math.min(end, textEnd));
		// the line of the closing bracket stays in sight, as that of an end tag does
		const endLine = !kind && /[)\]`}]/.test(text[end - 1]!) ? line - 1 : line;
		if (startLine < endLine && line > (ends.get(startLine) ?? 0)) {
			ends.set(startLine, line);
			folds.set(startLine, { startLine, endLine, kind });
		}
	}
}
