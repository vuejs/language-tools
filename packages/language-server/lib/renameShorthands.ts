import { forEachElementNode } from '@vue/content-mapper';
import type { VueVirtualCode } from '@vue/language-service';
import { camelize } from '@vue/shared';
import { URI } from 'vscode-uri';
import type { TypeScript } from 'vue-component-meta';
import { getNodeAt, toCheckedPositions } from './checkerQueries';

type Node = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).Node;
type SourceFile = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SourceFile;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;
type SyntaxKind = Node['kind'];
type NodeHandle = import('typescript/async', { with: { 'resolution-mode': 'import' }}).NodeHandle;
type PathKey = NodeHandle['path'];
type Snapshot = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Snapshot;
type Symbol = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Symbol;

export interface Position {
	line: number;
	character: number;
}

export interface RenameTextEdit {
	range: { start: Position; end: Position };
	newText: string;
}

/** The edits of a rename by document URI, which is how the TypeScript language server answers `textDocument/rename`. */
export type RenameChanges = Record<string, RenameTextEdit[]>;

/** A name of a template that is a key and the value of that key: `:foo-bar`, `{ foo }`. */
interface Shorthand {
	/** The range of the name in the source text. */
	start: number;
	end: number;
	/** The range that an edit replaces, up to where the value of an attribute goes. */
	replacedEnd: number;
	/** The name of the value. */
	valueName: string;
	write(key: string, value: string): string;
}

/** A file as the checker of a project has it, in the offsets and positions of its source text. */
interface CheckedFile {
	sourceFile: SourceFile;
	text: string;
	lineOffsets: number[];
}

/** The template code of the Vue file `fileName` of `project` for its source text `text`. */
export type VueCodeProvider = (project: Project, fileName: string, text: string) => VueVirtualCode | undefined;

/**
 * Adds to `changes`, the edits by which the TypeScript language server renames the name at `position` of `fileName`, the
 * edits of the shorthands of templates. Their generated code is a `key: value` with one place of the source for both,
 * which no edit of TypeScript can be written to, so that it leaves them out.
 *
 * TypeScript decides what is renamed: its references give the places, and a side of a shorthand takes the new name when
 * the edits give it to a declaration of that side. Every offset is one of the text in `snapshot`.
 */
export async function completeRenameChanges(
	ts: TypeScript,
	snapshot: Snapshot,
	fileName: string,
	position: Position,
	newName: string,
	changes: RenameChanges,
	getContentMapperExtensions: (project: Project) => string[],
	getVueCode: VueCodeProvider,
	isCancelled: () => boolean,
): Promise<RenameChanges> {
	const uris = new Map(Object.keys(changes).map(uri => [toFileName(URI.parse(uri)), uri]));
	const getChanges = (sourceFile: SourceFile) => changes[uris.get(toFileName(URI.file(sourceFile.fileName)))!] ?? [];
	const { getFile, getNamesAt, isKey, isNameKind, toDeclaredRange, toSourceRange } = createNameReader(ts);
	const added = new Map<string, Map<number, RenameTextEdit>>();

	const projects = snapshot.getProjects().filter(project => getContentMapperExtensions(project).length);
	const defaultProject = projects.length ? await snapshot.getDefaultProjectForFile(fileName) : undefined;
	const startFile = await defaultProject?.program.getSourceFile(fileName);
	if (!defaultProject || !startFile) {
		return changes;
	}
	const start = getChanges(startFile).find(({ range }) =>
		comparePositions(range.start, position) <= 0 && comparePositions(position, range.end) <= 0
	)?.range;
	if (!start) {
		return changes;
	}
	const startOffset = toOffset(getFile(startFile), start.start);
	const endOffset = toOffset(getFile(startFile), start.end);
	if (
		!getNamesAt(startFile, startOffset, ts.SpanMapFeature.Rename)
			.some(name => toSourceRange(startFile, name)?.end === endOffset)
	) {
		throw new Error(`${fileName} is not the text that TypeScript renamed in any more.`);
	}
	const starts = [{ fileName: startFile.fileName as string, offset: startOffset }];
	const defaultReferences = await getReferences(defaultProject);
	if (projects.some(project => project.id !== defaultProject.id)) {
		// another project may hold the declaration and not the file that the rename starts in
		for (const definition of await Promise.all(defaultReferences.map(({ definition }) => definition.resolve()))) {
			const range = toDeclaredRange(definition);
			if (range) {
				starts.push({ fileName: range.file.sourceFile.fileName, offset: range.start });
			}
		}
	}
	for (const project of projects) {
		if (isCancelled()) {
			return changes;
		}
		await completeProject(
			project,
			project.id === defaultProject.id ? defaultReferences : await getReferences(project),
		);
	}

	if (!added.size) {
		return changes;
	}
	const completed = { ...changes };
	for (const [fileName, edits] of added) {
		const uri = uris.get(toFileName(URI.file(fileName))) ?? URI.file(fileName).toString();
		completed[uri] = [...completed[uri] ?? [], ...edits.values()];
	}
	return completed;

	/** The references to what is renamed, from the first of `starts` that the project has. */
	async function getReferences(project: Project) {
		for (const { fileName, offset } of starts) {
			const sourceFile = await project.program.getSourceFile(fileName);
			if (!sourceFile) {
				continue;
			}
			const nodes = getNamesAt(sourceFile, offset, ts.SpanMapFeature.Rename);
			const entries = await Promise.all(
				nodes.map(node => project.languageService.getReferencedSymbolsForNode(node, node.getStart(sourceFile))),
			);
			return entries.flat();
		}
		return [];
	}

	async function completeProject(project: Project, references: Awaited<ReturnType<typeof getReferences>>) {
		const { checker } = project;
		const extensions = getContentMapperExtensions(project).map(extension => extension.toLowerCase());
		const handles = new Map<PathKey, NodeHandle[]>();
		for (const handle of references.flatMap(({ references }) => references)) {
			const { path } = handle;
			// the `default` of an `export default` is a reference too, whose handle has no node
			if (isNameKind(handle.kind) && extensions.some(extension => path.toLowerCase().endsWith(extension))) {
				let fileHandles = handles.get(path);
				if (!fileHandles) {
					handles.set(path, fileHandles = []);
				}
				fileHandles.push(handle);
			}
		}
		await Promise.all([...handles].map(([path, handles]) => completeFile(path, handles)));

		async function completeFile(path: PathKey, handles: NodeHandle[]) {
			// loaded once for all handles, which each load it when it is not there
			const sourceFile = await project.program.getSourceFileByPath(path);
			if (!sourceFile?.spanMap || isCancelled()) {
				return;
			}
			const file = getFile(sourceFile);
			const unwritten = new Set<number>();
			for (const node of await Promise.all(handles.map(handle => handle.resolve()))) {
				const range = node && toSourceRange(sourceFile, node);
				if (range) {
					unwritten.add(range.start);
				}
			}
			for (const { range } of getChanges(sourceFile)) {
				unwritten.delete(toOffset(file, range.start));
			}
			const vueCode = unwritten.size ? getVueCode(project, sourceFile.fileName, file.text) : undefined;
			const shorthands: Shorthand[] = [];
			for (const shorthand of vueCode ? getShorthands(vueCode) : []) {
				if (unwritten.delete(shorthand.start)) {
					shorthands.push(shorthand);
				}
				if (!unwritten.size) {
					break;
				}
			}
			const edits = await Promise.all(shorthands.map(shorthand => completeShorthand(file, shorthand)));
			if (edits.some(edit => !!edit)) {
				const fileEdits = added.get(sourceFile.fileName) ?? new Map<number, RenameTextEdit>();
				added.set(sourceFile.fileName, fileEdits);
				edits.forEach((edit, i) => edit && fileEdits.set(shorthands[i]!.start, edit));
			}
		}

		async function completeShorthand(file: CheckedFile, shorthand: Shorthand): Promise<RenameTextEdit | undefined> {
			const { sourceFile } = file;
			const names = getNamesAt(sourceFile, shorthand.start, ts.SpanMapFeature.References)
				.filter(name => toSourceRange(sourceFile, name)?.end === shorthand.end);
			const isAnyRenamed = async (nodes: Node[]) => (await Promise.all(nodes.map(isRenamed))).includes(true);
			const [key, value] = await Promise.all([
				isAnyRenamed(names.filter(isKey)),
				isAnyRenamed(names.filter(name => !isKey(name))),
			]);
			return key || value
				? {
					range: { start: toPosition(file, shorthand.start), end: toPosition(file, shorthand.replacedEnd) },
					newText: shorthand.write(
						key ? newName : file.text.slice(shorthand.start, shorthand.end),
						value ? newName : shorthand.valueName,
					),
				}
				: undefined;
		}

		/** Whether the rename gives the new name to a declaration of what `name` refers to. */
		async function isRenamed(name: Node) {
			const symbols: (Symbol | undefined)[] = [await checker.getSymbolAtLocation(name)];
			if (ts.isIdentifier(name) && ts.isPropertyAssignment(name.parent) && name.parent.name === name) {
				// the key of an object literal names a property of the type that the object literal is for
				const type = await checker.getContextualType(
					name.parent.parent as Parameters<typeof checker.getContextualType>[0],
				);
				const types = type?.isUnionType() ? await type.getTypes() : type ? [type] : [];
				symbols.push(...await Promise.all(types.map(type => type.getProperty(name.text))));
			}
			const found = symbols.filter(symbol => symbol !== undefined);
			const roots = await Promise.all(found.map(symbol => checker.getRootSymbols(symbol)));
			const declarations = await Promise.all(
				[...found, ...roots.flat()].flatMap(symbol => symbol.declarations.map(declaration => declaration.resolve())),
			);
			return declarations.some(declaration => {
				const range = toDeclaredRange(declaration);
				if (!declaration || !range) {
					return false;
				}
				const { line, character } = toPosition(range.file, range.start);
				return getChanges(range.file.sourceFile).some(({ range: { start }, newText }) =>
					start.line === line && start.character === character && declaresNewName(declaration, newText)
				);
			});
		}
	}

	/**
	 * Whether `newText`, which TypeScript writes at the name of `declaration`, gives the new name to what is declared. A
	 * name that stands for two becomes `NEW: foo` or `foo: NEW`, with `as` in imports and exports. Only `{ foo }` in an
	 * object literal declares the first of them, its key.
	 */
	function declaresNewName(declaration: Node, newText: string) {
		return newText === newName || (ts.isShorthandPropertyAssignment(declaration)
			? newText.startsWith(`${newName}: `)
			: newText.endsWith(`: ${newName}`) || newText.endsWith(` as ${newName}`));
	}
}

/** A shorthand that a rename starts on, and the place where TypeScript renames its variable from. */
export interface ShorthandRenameStart {
	/** The range of the shorthand's name, which holds the position that was asked for. */
	range: { start: Position; end: Position };
	/** The name of the variable: `fooBar` for `:foo-bar`. */
	placeholder: string;
	fileName: string;
	position: Position;
}

/**
 * Where to start the rename of the variable that the shorthand at `position` of the Vue file `sourceFile` reads, as
 * TypeScript refuses to start on the shorthand itself. Undefined where no shorthand is, where TypeScript starts by
 * itself (it reads `{ foo }` as it is written when `foo` is a constant of the script), and for a name that is not
 * declared. `refused` says what keeps a declared variable from being renamed.
 */
export async function getShorthandRenameStart(
	ts: TypeScript,
	project: Project,
	sourceFile: SourceFile,
	position: Position,
	getVueCode: VueCodeProvider,
): Promise<ShorthandRenameStart | { refused: string } | undefined> {
	const { checker, languageService, program } = project;
	const { getFile, getNamesAt, getRenamedName, isKey, isNameKind, toDeclaredRange, toSourceRange } = createNameReader(
		ts,
	);
	const file = getFile(sourceFile);
	const offset = toOffset(file, position);
	const vueCode = sourceFile.spanMap && getVueCode(project, sourceFile.fileName, file.text);
	const shorthand = vueCode && [...getShorthands(vueCode)].find(({ start, end }) => start <= offset && offset <= end);
	if (!shorthand) {
		return;
	}
	if (getRenamedName(sourceFile, shorthand.start)) {
		return;
	}
	const value = getNamesAt(sourceFile, shorthand.start, ts.SpanMapFeature.References)
		.find(name => !isKey(name) && toSourceRange(sourceFile, name)?.end === shorthand.end);
	const symbol = value && await checker.getSymbolAtLocation(value);
	if (!symbol?.declarations.length) {
		return;
	}

	const declarations = await Promise.all(symbol.declarations.map(declaration => declaration.resolve()));
	// what TypeScript says where the name is written out
	for (const declaration of declarations) {
		const declarationFile = declaration?.getSourceFile();
		if (declarationFile && await program.isSourceFileDefaultLibrary(declarationFile)) {
			return { refused: 'You cannot rename elements that are defined in the standard TypeScript library.' };
		}
		if (declarationFile?.fileName.includes('/node_modules/')) {
			return { refused: "You cannot rename elements that are defined in a 'node_modules' folder." };
		}
	}

	const start = await findStart(declarations) ?? await findStart(await getReferences(value!));
	if (!start) {
		return {
			refused: `"${shorthand.valueName}" cannot be renamed from here: TypeScript finds no name to start at. `
				+ `If a script declares it with the shorthand "{ ${shorthand.valueName} }", write its value out there first.`,
		};
	}
	return {
		range: { start: toPosition(file, shorthand.start), end: toPosition(file, shorthand.end) },
		placeholder: shorthand.valueName,
		fileName: start.file.sourceFile.fileName,
		position: toPosition(start.file, start.start),
	};

	/** The first of `nodes` at which TypeScript starts a rename of all that `symbol` is. */
	async function findStart(nodes: (Node | undefined)[]) {
		for (const node of nodes) {
			const range = toDeclaredRange(node);
			const name = range && getRenamedName(range.file.sourceFile, range.start);
			if (
				name
				// a rename from `{ foo }` is one of the variable `foo`, not of the property that it declares
				&& !ts.isShorthandPropertyAssignment(name.parent)
				&& hasDeclarationsOf(await checker.getSymbolAtLocation(name))
			) {
				return range;
			}
		}
	}

	/** A property of a union is declared in each of its types, and a rename from one of them leaves the others. */
	function hasDeclarationsOf(other: Symbol | undefined) {
		const toKey = ({ sourceFileId, index }: NodeHandle) => `${sourceFileId}:${index}`;
		const keys = new Set(symbol!.declarations.map(toKey));
		return other?.declarations.length === keys.size && other.declarations.every(handle => keys.has(toKey(handle)));
	}

	async function getReferences(name: Node) {
		const entries = await languageService.getReferencedSymbolsForNode(name, name.getStart(sourceFile));
		return await Promise.all(
			entries.flatMap(({ references }) => references).filter(({ kind }) => isNameKind(kind)).map(handle =>
				handle.resolve()
			),
		);
	}
}

/** Reads the names of the files that the checker has, and their places in the source texts. */
function createNameReader(ts: TypeScript) {
	const files = new Map<SourceFile, CheckedFile>();
	const nameKinds = new Set<SyntaxKind>([
		ts.SyntaxKind.Identifier,
		ts.SyntaxKind.StringLiteral,
		ts.SyntaxKind.NoSubstitutionTemplateLiteral,
	]);
	const isNameKind = (kind: SyntaxKind) => nameKinds.has(kind);
	return { getFile, getNamesAt, getRenamedName, isKey, isNameKind, toDeclaredRange, toSourceRange };

	function getFile(sourceFile: SourceFile) {
		let file = files.get(sourceFile);
		if (!file) {
			const text = sourceFile.spanMap ? sourceFile.originalText : sourceFile.text;
			const lineOffsets = [0];
			for (const { index, 0: lineBreak } of text.matchAll(/\r\n?|\n/g)) {
				lineOffsets.push(index + lineBreak.length);
			}
			files.set(sourceFile, file = { sourceFile, text, lineOffsets });
		}
		return file;
	}

	/** The identifiers and the names in string literals that the source text at `offset` maps to. */
	function getNamesAt(sourceFile: SourceFile, offset: number, feature: Parameters<typeof toCheckedPositions>[2]) {
		return [
			...new Set(
				toCheckedPositions(sourceFile, offset, feature).map(position => getNodeAt(sourceFile, position, true)),
			),
		]
			.filter(node => isNameKind(node.kind) && toSourceRange(sourceFile, node)?.start === offset);
	}

	/** The name that TypeScript renames when asked to at `offset`: the first that the source text is written out in. */
	function getRenamedName(sourceFile: SourceFile, offset: number) {
		if (!sourceFile.spanMap) {
			const node = getNodeAt(sourceFile, offset, true);
			return isNameKind(node.kind) ? node : undefined;
		}
		for (
			const { position, fidelity } of sourceFile.spanMap.originalToVirtualPositions(offset, ts.SpanMapFeature.Rename)
		) {
			const node = getNodeAt(sourceFile, position, true);
			if (ts.SpanMap.isExact(fidelity) && isNameKind(node.kind) && node.getStart(sourceFile) <= position) {
				return toSourceRange(sourceFile, node, ts.SpanMap.isExact) && node;
			}
		}
	}

	/** Whether a name at a shorthand is its key: that of the generated property, or the name of a class. */
	function isKey(node: Node) {
		return !ts.isIdentifier(node) || ts.isPropertyAssignment(node.parent) && node.parent.name === node;
	}

	function toSourceRange(sourceFile: SourceFile, node: Node, accepts = ts.SpanMap.isSingleSegment) {
		const quote = ts.isIdentifier(node) ? 0 : 1;
		const range = { pos: node.getStart(sourceFile) + quote, end: node.end - quote };
		if (!sourceFile.spanMap) {
			return { start: range.pos, end: range.end };
		}
		const { range: { pos, end }, fidelity } = sourceFile.spanMap.virtualToOriginalSpan(range);
		return accepts(fidelity) ? { start: pos, end } : undefined;
	}

	function toDeclaredRange(declaration: Node | undefined) {
		const name = (declaration as { name?: Node } | undefined)?.name ?? declaration;
		if (name && isNameKind(name.kind)) {
			const sourceFile = name.getSourceFile();
			const range = toSourceRange(sourceFile, name);
			return range && { file: getFile(sourceFile), ...range };
		}
	}
}

/** The shorthands of the template, at their offsets in the source text of the file. */
function* getShorthands({ ir, scriptAnalysis }: VueVirtualCode): Generator<Shorthand> {
	const { template } = ir;
	if (!template?.ast) {
		return;
	}
	for (const { props } of forEachElementNode(template.ast)) {
		for (const prop of props) {
			// NodeTypes.DIRECTIVE
			if (
				prop.type === 7 && prop.name === 'bind' && prop.arg && prop.exp?.loc.start.offset === prop.arg.loc.start.offset
			) {
				const { start, end, source } = prop.arg.loc;
				const modifiers = template.content.slice(end.offset, prop.loc.end.offset);
				const valueName = camelize(source);
				yield {
					start: template.offset + start.offset,
					end: template.offset + end.offset,
					replacedEnd: template.offset + prop.loc.end.offset,
					valueName,
					write: (key, value) => camelize(key) === value ? key + modifiers : `${key}${modifiers}="${value}"`,
				};
			}
		}
	}
	// the scopes of the whole template are resolved only where the attributes do not have all
	for (const { expressions } of scriptAnalysis.getTemplateScope().blockScopes.values()) {
		for (const [expressionStart, { references }] of expressions.get(template) ?? []) {
			for (const { name, isShorthand, end } of references) {
				if (isShorthand && name) {
					const nameEnd = template.offset + expressionStart + end;
					yield {
						start: nameEnd - name.length,
						end: nameEnd,
						replacedEnd: nameEnd,
						valueName: name,
						write: (key, value) => key === value ? key : `${key}: ${value}`,
					};
				}
			}
		}
	}
}

function toOffset({ lineOffsets, text }: CheckedFile, { line, character }: Position) {
	return Math.min((lineOffsets[line] ?? text.length) + character, text.length);
}

function toPosition({ lineOffsets }: CheckedFile, offset: number): Position {
	let line = lineOffsets.findIndex(lineOffset => lineOffset > offset);
	line = (line < 0 ? lineOffsets.length : line) - 1;
	return { line, character: offset - lineOffsets[line]! };
}

function comparePositions(a: Position, b: Position) {
	return a.line - b.line || a.character - b.character;
}

function toFileName(uri: URI) {
	return uri.fsPath.replace(/\\/g, '/');
}
