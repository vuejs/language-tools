import { escapeCssName, forEachElementNode, hasManyStringForms, type IRTemplate } from '@vue/content-mapper';
import { canRenameEvent, getEmitVariables, getEventKey } from '@vue/content-mapper/lib/script/eventNames.js';
import type { VueVirtualCode } from '@vue/language-service';
import { forEachScopeExpression } from '@vue/language-service/lib/virtualCodeQueries';
import { camelize, hyphenate } from '@vue/shared';
import { URI } from 'vscode-uri';
import type { TypeScript } from 'vue-component-meta';
import { getNodeAt, toCheckedPositions } from './checkerQueries.js';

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

/**
 * A name of a template that no edit of TypeScript can be written to: a shorthand, which is a key and the value of that
 * key (`:foo-bar`, `{ foo }`), or the name of a prop in another spelling than in its generated code (`foo-bar="x"`).
 */
interface TemplateName {
	/** The range of the name in the source text. */
	start: number;
	end: number;
	/** The range that an edit replaces, up to where the value of an attribute goes. */
	replacedEnd: number;
	/** The name of the value of a shorthand. */
	valueName?: string;
	/** What replaces the name when its key or its value gets a new name. */
	write(newKey: string | undefined, newValue: string | undefined): string;
}

/** A file as the checker of a project has it, in the offsets and positions of its source text. */
interface CheckedFile {
	sourceFile: SourceFile;
	text: string;
	lineOffsets: number[];
}

/** The template code of the Vue file `fileName` of `project` for its source text `text`. */
export type VueCodeProvider = (
	project: Project,
	fileName: string,
	text: string,
) => Promise<VueVirtualCode | undefined>;

/**
 * Adds to `changes`, the edits by which the TypeScript language server renames the name at `position` of `fileName`, the
 * edits of the template names, of the names of events and of the class names in styles that it leaves out, as none of its
 * edits can be written to them. In its edits of a style, the new name gets the escapes that it needs in CSS. Its edits of
 * the events of a component are left out where it only takes them for an equal string of other code.
 *
 * TypeScript decides what is renamed: its references give the places, and a side of a shorthand takes the new name when
 * the edits give it to a declaration of that side, like the only side of another name. Every offset is one of the text in `snapshot`.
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
	const newClassText = escapeCssName(newName);
	/** By file name, the edits by the offsets of what they replace, which can be an edit of TypeScript. */
	const added = new Map<string, Map<number, RenameTextEdit>>();
	const dropped = new Set<RenameTextEdit>();

	const projects = snapshot.getProjects().filter(project => getContentMapperExtensions(project).length);
	const defaultProject = projects.length ? await snapshot.getDefaultProjectForFile(fileName) : undefined;
	const startFile = await defaultProject?.program.getSourceFile(fileName);
	if (!defaultProject || !startFile) {
		return changes;
	}
	const start = await getStart(defaultProject, startFile);
	if (!start) {
		return changes;
	}
	const { start: startOffset, end: endOffset } = start;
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

	if (!added.size && !dropped.size) {
		return changes;
	}
	const completed: RenameChanges = Object.fromEntries(
		Object.entries(changes)
			.map(([uri, edits]) => [uri, edits.filter(edit => !dropped.has(edit))] as const)
			.filter(([, edits]) => edits.length),
	);
	for (const [fileName, edits] of added) {
		const uri = uris.get(toFileName(URI.file(fileName))) ?? URI.file(fileName).toString();
		const fileEdits = [...edits.values()];
		const isReplaced = ({ range }: RenameTextEdit) =>
			fileEdits.some(edit => !comparePositions(edit.range.start, range.start));
		completed[uri] = [...(completed[uri] ?? []).filter(edit => !isReplaced(edit)), ...fileEdits];
	}
	return completed;

	/**
	 * The range of what is renamed: that of an edit of TypeScript, or of a class name or the name of an event if TypeScript
	 * can write none of its places.
	 */
	async function getStart(project: Project, sourceFile: SourceFile) {
		const file = getFile(sourceFile);
		const offset = toOffset(file, position);
		const names = getChanges(sourceFile).map(({ range }) => ({
			start: toOffset(file, range.start),
			end: toOffset(file, range.end),
		}));
		// TypeScript renames a string at its quotes, too
		const name = findNameAt(names, offset) ?? findNameAt(names, offset + 1) ?? findNameAt(names, offset - 1);
		if (name) {
			return name;
		}
		const vueCode = sourceFile.spanMap && !Object.keys(changes).length
			&& await getVueCode(project, sourceFile.fileName, file.text);
		return vueCode
			? findNameAt(getClassNames(vueCode), offset) ?? findRenamedEvent(vueCode, offset)
			: undefined;
	}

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
			/** The places that TypeScript found by a property, and not by the type of a string. */
			const properties = new Set<number>();
			let hasStrings = false;
			for (const node of await Promise.all(handles.map(handle => handle.resolve()))) {
				const range = node && toSourceRange(sourceFile, node);
				if (range) {
					unwritten.add(range.start);
					if (ts.isIdentifier(node)) {
						properties.add(range.start);
					}
					else {
						hasStrings = true;
					}
				}
			}
			const written = new Set(getChanges(sourceFile).map(({ range }) => toOffset(file, range.start)));
			for (const start of written) {
				unwritten.delete(start);
			}
			const vueCode = unwritten.size || hasStrings || newClassText !== newName
				? await getVueCode(project, sourceFile.fileName, file.text)
				: undefined;
			const fileEdits = added.get(sourceFile.fileName) ?? new Map<number, RenameTextEdit>();
			for (const { start, end } of vueCode ? getClassNames(vueCode) : []) {
				if (unwritten.delete(start) || written.has(start)) {
					fileEdits.set(start, {
						range: { start: toPosition(file, start), end: toPosition(file, end) },
						newText: newClassText,
					});
				}
			}
			for (const { start, end, isDeclared } of vueCode ? getEventNames(vueCode) : []) {
				if (properties.has(start)) {
					if (unwritten.delete(start)) {
						fileEdits.set(start, {
							range: { start: toPosition(file, start), end: toPosition(file, end) },
							newText: newName,
						});
					}
				}
				else if (isDeclared) {
					for (const edit of getChanges(sourceFile)) {
						if (toOffset(file, edit.range.start) === start) {
							dropped.add(edit);
						}
					}
				}
			}
			if (fileEdits.size) {
				// before the shorthands, which can have a class as their key
				added.set(sourceFile.fileName, fileEdits);
			}
			const names: TemplateName[] = [];
			for (const name of vueCode ? getTemplateNames(vueCode) : []) {
				if (unwritten.delete(name.start)) {
					names.push(name);
				}
				if (!unwritten.size) {
					break;
				}
			}
			const edits = await Promise.all(names.map(name => completeName(file, name)));
			if (edits.some(edit => !!edit)) {
				added.set(sourceFile.fileName, fileEdits);
				edits.forEach((edit, i) => edit && fileEdits.set(names[i]!.start, edit));
			}
		}

		async function completeName(
			file: CheckedFile,
			{ start, end, replacedEnd, valueName, write }: TemplateName,
		): Promise<RenameTextEdit | undefined> {
			const { sourceFile } = file;
			const names = getNamesAt(sourceFile, start, ts.SpanMapFeature.References)
				.filter(name => toSourceRange(sourceFile, name)?.end === end);
			const isValue = (name: Node) => valueName !== undefined && !isKey(name);
			const isAnyRenamed = async (nodes: Node[]) => (await Promise.all(nodes.map(isRenamed))).includes(true);
			const [key, value] = await Promise.all([
				isAnyRenamed(names.filter(name => !isValue(name))),
				isAnyRenamed(names.filter(isValue)),
			]);
			return key || value
				? {
					range: { start: toPosition(file, start), end: toPosition(file, replacedEnd) },
					newText: write(key ? newName : undefined, value ? newName : undefined),
				}
				: undefined;
		}

		/** Whether the rename gives the new name to a declaration of what `name` refers to. */
		async function isRenamed(name: Node) {
			const symbol = await checker.getSymbolAtLocation(name);
			const found = [...symbol ? [symbol] : [], ...await getContextualProperties(ts, checker, name)];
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
				return added.get(range.file.sourceFile.fileName)?.get(range.start)?.newText === newClassText
					|| getChanges(range.file.sourceFile).some(({ range: { start }, newText }) =>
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

/** The properties that the key `name` of an object literal names in the type that the object literal is for. */
async function getContextualProperties(ts: TypeScript, checker: Project['checker'], name: Node) {
	if (
		!ts.isIdentifier(name) && !ts.isStringLiteral(name) || !ts.isPropertyAssignment(name.parent)
		|| name.parent.name !== name
	) {
		return [];
	}
	const type = await checker.getContextualType(name.parent.parent as Parameters<typeof checker.getContextualType>[0]);
	const types = type?.isUnionType() ? await type.getTypes() : type ? [type] : [];
	const properties = await Promise.all(types.map(type => type.getProperty(name.text)));
	return properties.filter(property => property !== undefined);
}

/**
 * A template name, a class name that a style writes with escapes, or the name of an event that is no identifier, that a
 * rename starts on, and the place where TypeScript starts the same rename.
 */
export interface TemplateRenameStart {
	/** The range of the name, which holds the position that was asked for. */
	range: { start: Position; end: Position };
	/** The name that is renamed: `fooBar` for `:foo-bar`, `md:flex` for `.md\:flex`, `foo-bar` for `emit('foo-bar')`. */
	placeholder: string;
	/** Undefined where TypeScript writes none of the places of the name, as for a class that only styles have. */
	start: { fileName: string; position: Position } | undefined;
}

/**
 * Where to start the rename of what the name at `position` of the Vue file `sourceFile` refers to, as TypeScript refuses
 * to start on the name itself: the variable that a shorthand reads, the prop that `foo-bar="x"` passes, the class that a
 * style writes with escapes, or the event `foo-bar`. Undefined where no such name is, where TypeScript starts by itself (it reads `{ foo }` as it
 * is written when `foo` is a constant of the script), and for a name that is not declared. `refused` says what keeps a
 * declared one from being renamed.
 */
export async function getTemplateRenameStart(
	ts: TypeScript,
	project: Project,
	sourceFile: SourceFile,
	position: Position,
	getVueCode: VueCodeProvider,
): Promise<TemplateRenameStart | { refused: string } | undefined> {
	const { checker, languageService, program } = project;
	const { getFile, getNamesAt, getRenamedNames, isKey, isNameKind, toDeclaredRange, toSourceRange } = createNameReader(
		ts,
	);
	const file = getFile(sourceFile);
	const offset = toOffset(file, position);
	const vueCode = sourceFile.spanMap && await getVueCode(project, sourceFile.fileName, file.text);
	const className = vueCode && findNameAt(getClassNames(vueCode), offset);
	const eventName = vueCode && findRenamedEvent(vueCode, offset);
	const foundName = className ?? eventName ?? (vueCode && findNameAt(getTemplateNames(vueCode), offset));
	if (!foundName) {
		return;
	}
	const { start, end, valueName }: Pick<TemplateName, 'start' | 'end' | 'valueName'> = foundName;
	const renamedNames = getRenamedNames(sourceFile, start);
	if (eventName ? renamedNames.some(ts.isIdentifier) : renamedNames.length) {
		// at the quotes, TypeScript would rename the equal strings and not the event
		return eventName && (offset < start || end < offset)
			? {
				range: { start: toPosition(file, start), end: toPosition(file, end) },
				placeholder: eventName.text,
				start: { fileName: sourceFile.fileName, position: toPosition(file, start) },
			}
			: undefined;
	}
	const names = getNamesAt(sourceFile, start, ts.SpanMapFeature.References)
		.filter(name => toSourceRange(sourceFile, name)?.end === end);
	let name: Node | undefined;
	let symbol: Symbol | undefined;
	if (className || eventName) {
		name = className ? names[0] : names.find(ts.isIdentifier);
		symbol = name && await checker.getSymbolAtLocation(name);
	}
	else if (valueName === undefined) {
		for (name of names) {
			[symbol] = (await getContextualProperties(ts, checker, name)).filter(({ declarations }) => declarations.length);
			if (symbol) {
				break;
			}
		}
	}
	else {
		name = names.find(name => !isKey(name));
		symbol = name && await checker.getSymbolAtLocation(name);
	}
	if (!name || !symbol?.declarations.length) {
		return;
	}
	const { declarations: declarationHandles, name: symbolName } = symbol;

	const declarations = await Promise.all(declarationHandles.map(declaration => declaration.resolve()));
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

	const placeholder = eventName?.text ?? valueName ?? symbolName;
	if (className && hasManyStringForms(placeholder)) {
		return {
			refused:
				`"${placeholder}" cannot be renamed: a string can write it in more than one way, and TypeScript finds only one.`,
		};
	}
	const declared = await findStart(declarations) ?? await findStart(await getReferences(name));
	if (!declared && !className && !eventName) {
		return {
			refused: `"${placeholder}" cannot be renamed from here: TypeScript finds no name to start at. `
				+ `If a script declares it with the shorthand "{ ${placeholder} }", write its value out there first.`,
		};
	}
	return {
		range: { start: toPosition(file, start), end: toPosition(file, end) },
		placeholder,
		start: declared && {
			fileName: declared.file.sourceFile.fileName,
			position: toPosition(declared.file, declared.start),
		},
	};

	/** The first of `nodes` at which TypeScript starts a rename of all that is declared. */
	async function findStart(nodes: (Node | undefined)[]) {
		for (const node of nodes) {
			const range = toDeclaredRange(node);
			for (const name of range ? getRenamedNames(range.file.sourceFile, range.start) : []) {
				if (
					// a rename from `{ foo }` is one of the variable `foo`, not of the property that it declares
					!ts.isShorthandPropertyAssignment(name.parent)
					&& hasDeclarationsOf(await checker.getSymbolAtLocation(name))
				) {
					return range;
				}
			}
		}
	}

	/** A property of a union is declared in each of its types, and a rename from one of them leaves the others. */
	function hasDeclarationsOf(other: Symbol | undefined) {
		const toKey = ({ sourceFileId, index }: NodeHandle) => `${sourceFileId}:${index}`;
		const keys = new Set(declarationHandles.map(toKey));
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
	return { getFile, getNamesAt, getRenamedNames, isKey, isNameKind, toDeclaredRange, toSourceRange };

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

	/** The names that TypeScript renames when asked to at `offset`: those that the source text is written out in. */
	function getRenamedNames(sourceFile: SourceFile, offset: number) {
		if (!sourceFile.spanMap) {
			const node = getNodeAt(sourceFile, offset, true);
			return isNameKind(node.kind) ? [node] : [];
		}
		return sourceFile.spanMap.originalToVirtualPositions(offset, ts.SpanMapFeature.Rename)
			.filter(({ fidelity }) => ts.SpanMap.isExact(fidelity))
			.map(({ position }) => ({ position, node: getNodeAt(sourceFile, position, true) }))
			.filter(({ position, node }) =>
				isNameKind(node.kind) && node.getStart(sourceFile) <= position
				&& toSourceRange(sourceFile, node, ts.SpanMap.isExact)
			)
			.map(({ node }) => node);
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

/** The class names of the styles, without the dots before them, at their offsets in the source text of the file. */
function* getClassNames({ ir }: VueVirtualCode) {
	for (const style of ir.styles) {
		for (const { text, offset } of style.classNames) {
			const start = style.offset + offset;
			yield { start: start + 1, end: start + text.length };
		}
	}
}

/** The name of an event at `offset` or in the quotes there, if the event can have another name. */
function findRenamedEvent(vueCode: VueVirtualCode, offset: number) {
	for (const name of getEventNames(vueCode)) {
		const around = name.isQuoted ? 1 : 0;
		if (name.start - around <= offset && offset <= name.end + around) {
			return canRenameEvent(name.text) ? name : undefined;
		}
	}
}

/**
 * The names of the events of `defineEmits`, there and where the component emits them, without the quotes, at their offsets
 * in the source text of the file. `isDeclared`: whether `defineEmits` has the name, and not a type of another place.
 */
function* getEventNames(vueCode: VueVirtualCode) {
	const { ir: { scriptSetup }, scriptAnalysis } = vueCode;
	const defineEmits = scriptAnalysis.getScriptSetupRanges()?.defineEmits;
	if (!scriptSetup || !defineEmits) {
		return;
	}
	const toKey = (text: string) => getEventKey(text) ?? text;
	const declaredKeys = new Set(defineEmits.declaredNames.map(({ text }) => toKey(text)));
	for (const name of [...defineEmits.declaredNames, ...defineEmits.emittedNames]) {
		const { start, end, text } = name;
		yield {
			...name,
			start: scriptSetup.offset + start,
			end: scriptSetup.offset + end,
			isDeclared: declaredKeys.has(toKey(text)),
		};
	}
	const variables = getEmitVariables(defineEmits);
	for (const { block, expression, offsets } of forEachScopeExpression(vueCode)) {
		for (const { name, local, eventNames } of expression.references) {
			for (const eventName of eventNames && !local && variables.has(name) ? eventNames : []) {
				const { start, end, text } = eventName;
				yield {
					...eventName,
					start: block.offset + offsets.toSource(start),
					end: block.offset + offsets.toSource(end),
					isDeclared: declaredKeys.has(toKey(text)),
				};
			}
		}
	}
}

function findNameAt<T extends { start: number; end: number }>(names: Iterable<T>, offset: number) {
	for (const name of names) {
		if (name.start <= offset && offset <= name.end) {
			return name;
		}
	}
}

/**
 * The names of the template and of the `v-bind()`s in the styles that TypeScript may not be able to write, at their
 * offsets in the source text of the file: the names of props, also where they are no shorthands, and the shorthands of
 * object literals.
 */
function* getTemplateNames(vueCode: VueVirtualCode): Generator<TemplateName> {
	const { ir } = vueCode;
	if (ir.template) {
		yield* getPropNames(ir.template);
	}
	// the scopes of the whole template are resolved only where the attributes do not have all
	for (const { block, expression, offsets } of forEachScopeExpression(vueCode)) {
		for (const { name, isShorthand, offset, end } of expression.references) {
			if (isShorthand && name) {
				const nameEnd = block.offset + offsets.toSource(end);
				yield {
					start: block.offset + offsets.toSource(offset),
					end: nameEnd,
					replacedEnd: nameEnd,
					valueName: name,
					write: (key = name, value = name) => key === value ? key : `${key}: ${value}`,
				};
			}
		}
	}
}

function* getPropNames(template: IRTemplate): Generator<TemplateName> {
	if (!template.ast) {
		return;
	}
	for (const { props } of forEachElementNode(template.ast)) {
		for (const prop of props) {
			// NodeTypes.ATTRIBUTE
			const loc = prop.type === 6 ? prop.nameLoc : prop.arg?.loc;
			if (!loc) {
				continue;
			}
			const { start, end, source } = loc;
			const range = { start: template.offset + start.offset, end: template.offset + end.offset };
			if (prop.type === 7 && prop.name === 'bind' && prop.exp?.loc.start.offset === start.offset) {
				const modifiers = template.content.slice(end.offset, prop.loc.end.offset);
				yield {
					...range,
					replacedEnd: template.offset + prop.loc.end.offset,
					valueName: camelize(source),
					write(newKey, newValue) {
						const key = newKey === undefined ? source : toPropName(newKey, source);
						const value = newValue ?? camelize(source);
						return camelize(key) === value ? key + modifiers : `${key}${modifiers}="${value}"`;
					},
				};
			}
			else if (prop.type === 6 || prop.name === 'bind' || prop.name === 'model') {
				yield { ...range, replacedEnd: range.end, write: newKey => toPropName(newKey ?? source, source) };
			}
		}
	}
}

/** The prop `name` in the spelling of `source`, the name that it replaces, where that spelling stands for `name`. */
function toPropName(name: string, source: string) {
	const hyphenated = hyphenate(name);
	return source.includes('-') && camelize(hyphenated) === name ? hyphenated : name;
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
