import type { CompletionItemKind } from '@volar/language-service';
import type { VueVirtualCode } from './virtualCode/index.js';

type Response<T> = T | null | undefined | Promise<T | null | undefined>;

/** An edit in UTF-16 offsets of a file's source text. */
export interface TextEdit {
	pos: number;
	end: number;
	newText: string;
}

/** A component a module of the project exports. */
export interface AutoImportComponent {
	/** The name the component is imported and used as. */
	name: string;
	fileName: string;
	exportName: string;
	/** `fileName` relative to the project's current directory. */
	description: string;
}

/** A value that TypeScript can import, from a file of the project or from a package. */
export interface AutoImport {
	name: string;
	specifier: string;
	/** As TypeScript shows and sorts it in a script. */
	kind?: CompletionItemKind;
	sortText?: string;
}

/** The values known when a list is asked for that a user waits for. */
export interface KnownAutoImports {
	imports: AutoImport[];
	/** Whether TypeScript still lists them, or the text that it has of the file is another one. */
	isIncomplete: boolean;
}

/** The components known when a list is asked for that a user waits for. */
export interface KnownAutoImportComponents {
	components: AutoImportComponent[];
	/** Whether the project has more components, or may have. */
	isIncomplete: boolean;
}

export interface ComponentPropInfo {
	name: string;
	description?: string;
	optional?: boolean;
	boolean?: boolean;
}

/**
 * What a name stands for: a variable, which can have a ref that the template unwraps, or an entry of `getObjectKeys`, a key of the
 * type of the object or a member of the template scope.
 */
export type NameKind = 'variable' | 'unwrappedVariable' | 'objectKey' | 'scopeMember';

/** What completes a key of an object literal. */
export interface ObjectKeys {
	/**
	 * Whether the object has a type with keys: `entries` are those that it does not set elsewhere, as TypeScript lists them. If
	 * not, they are the names of the template that a shorthand property can read, without those that its `v-for`s and slots declare.
	 */
	isTyped: boolean;
	entries: ObjectKey[];
}

export interface ObjectKey {
	/** The key in the quotes that it needs, with a `?` behind it if it is optional. */
	name: string;
	/** The key without the `?`, where it has one. */
	insertText?: string;
	kind?: CompletionItemKind;
	sortText?: string;
}

/**
 * What a missing argument, array element or property value may be: the text of a string, the code of a number or bigint,
 * or the name of an enum.
 */
export interface ExpectedValue {
	kind: 'string' | 'number' | 'enum';
	text: string;
}

/** What a name of the template reads. */
export interface ReadValue {
	name: string;
	/** As a hover prints them; several where the generated code reads the value at places that narrow it differently. */
	types: string[];
}

/** A variable that a name of the template can read. */
export interface VariableInfo {
	/** As a hover prints the type of the value that the template reads. */
	type: string;
	/** Markdown, empty without a documentation. */
	description: string;
}

/** A quick fix that imports an unresolved name. */
export interface ImportFix {
	title: string;
	edits: readonly TextEdit[];
}

/** A location in a file's source text. */
export interface DefinitionLocation {
	fileName: string;
	range: {
		start: { line: number; character: number };
		end: { line: number; character: number };
	};
}

export interface ExtractPropsInfo {
	name: string;
	type: string;
	model: boolean;
}

/**
 * The questions to TypeScript. `code` is the version of the file `fileName` that a question is about, in whose text its offsets and
 * those of the answer are. TypeScript can have another text of the file, as an edit reaches it earlier or later: a question about a
 * place that is another one there has no answer.
 */
export interface Requests {
	collectExtractProps(
		fileName: string,
		templateCodeRange: [number, number],
		code: VueVirtualCode,
	): Response<ExtractPropsInfo[]>;
	/** Edits in UTF-16 offsets of `fileName`'s source text that add a default import of `incomingFileName`. */
	getDefaultImportEdits(
		fileName: string,
		incomingFileName: string,
		code: VueVirtualCode,
	): Response<readonly TextEdit[]>;
	isRefAtPosition(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<boolean>;
	/**
	 * The values that the template or a `v-bind()` in a style reads by the name at `position` of `fileName`'s source text,
	 * where the hover of TypeScript, which shows the binding, does not show them.
	 */
	getReadValue(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<ReadValue>;
	/**
	 * What `name` is for an expression of the template, or of a `v-bind()` in a style, at `position` of `fileName`'s source
	 * text, where a name can stand.
	 */
	getVariableInfo(
		fileName: string,
		position: number,
		name: string,
		kind: NameKind,
		code: VueVirtualCode,
	): Response<VariableInfo>;
	/** What completes the key of an object literal that starts, or is missing, at `position` of `fileName`'s source text. */
	getObjectKeys(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<ObjectKeys>;
	/**
	 * The literals, and the enums of the enum members, of the type that the code expects of the argument, array
	 * element or property value that is missing at `position` of `fileName`'s source text, right after the token before it.
	 */
	getExpectedValues(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<ExpectedValue[]>;
	/** Whether TypeScript renames the code at `position` of `fileName`'s source text. */
	isRenamedByTypeScript(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<boolean>;
	getComponentDirectives(
		fileName: string,
		code: VueVirtualCode,
	): Response<string[]>;
	/** The metadata of the component element that `position` of the template lies in (or after the start of). */
	getComponentMeta(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<import('vue-component-meta').ComponentMeta>;
	getComponentNames(
		fileName: string,
		code: VueVirtualCode,
	): Response<string[]>;
	getComponentProps(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<ComponentPropInfo[]>;
	getComponentSlots(
		fileName: string,
		code: VueVirtualCode,
	): Response<string[]>;
	/** The attributes of the intrinsic element that `position` of the template lies in (or after the start of). */
	getElementAttrs(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<ComponentPropInfo[]>;
	getElementNames(
		fileName: string,
		code: VueVirtualCode,
	): Response<string[]>;
	/** The components that the modules of `fileName`'s project, other than external libraries, export. */
	getAutoImportComponents(
		fileName: string,
	): Response<AutoImportComponent[]>;
	/**
	 * What `getAutoImportComponents` gives or, when that takes long in a large project, the components of the project's Vue
	 * files, which are known early.
	 */
	getKnownAutoImportComponents(
		fileName: string,
	): Response<KnownAutoImportComponents>;
	/**
	 * What TypeScript can import into the Vue file `fileName` by a name with a word that begins with `letter`, other than the names
	 * of the template scope.
	 */
	getAutoImports(
		fileName: string,
		letter: string,
		code: VueVirtualCode,
	): Response<KnownAutoImports>;
	/** Edits that import `component` into the Vue file `fileName` under its `name`. */
	getComponentImportEdits(
		fileName: string,
		component: AutoImportComponent,
		code: VueVirtualCode,
	): Response<readonly TextEdit[]>;
	/** Edits that import `entry` into the Vue file `fileName`. */
	getImportEdits(
		fileName: string,
		entry: AutoImport,
		code: VueVirtualCode,
	): Response<readonly TextEdit[]>;
	/**
	 * Quick fixes that import, into the Vue file `fileName`, the components named like the tag of the component element
	 * starting at `elementPosition` of the template when that tag resolves to nothing, otherwise what TypeScript can
	 * import by the unresolved name at `position` of the file's source text.
	 */
	getImportFixes(
		fileName: string,
		position: number,
		elementPosition: number | undefined,
		code: VueVirtualCode,
	): Response<ImportFix[]>;
	/**
	 * The declaration of the component of the element that `position` of the template lies in (or after the start of),
	 * when another file declares it.
	 */
	getComponentDefinition(
		fileName: string,
		position: number,
		code: VueVirtualCode,
	): Response<DefinitionLocation>;
	/**
	 * Where the component of the element at `elementPosition` of the template declares the event of the listener whose
	 * argument `name` is at `position` of the template, when TypeScript has no definition of it.
	 */
	getEventDefinitions(
		fileName: string,
		elementPosition: number,
		position: number,
		name: string,
		code: VueVirtualCode,
	): Response<DefinitionLocation[]>;
	/**
	 * The documentation of the event of the listener whose argument `name` is at `position` of the template, where the
	 * component of the element at `elementPosition` declares it, when TypeScript shows none.
	 */
	getEventDescription(
		fileName: string,
		elementPosition: number,
		position: number,
		name: string,
		code: VueVirtualCode,
	): Response<string>;
}
