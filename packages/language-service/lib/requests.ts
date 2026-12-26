type Response<T> = T | null | undefined | Promise<T | null | undefined>;

/** An edit in UTF-16 offsets of a file's source text. */
export interface TextEdit {
	pos: number;
	end: number;
	newText: string;
}

/** A value a module of the project exports. */
export interface AutoImportExport {
	/** The name the value is imported and used as. */
	name: string;
	fileName: string;
	exportName: string;
	/** `fileName` relative to the project's current directory. */
	description: string;
	kind: 'class' | 'function' | 'variable';
}

/** A component a module of the project exports. */
export type AutoImportComponent = AutoImportExport;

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

/** A property that an object literal can set. */
export interface ObjectLiteralKey {
	name: string;
	optional: boolean;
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

export interface Requests {
	collectExtractProps(
		fileName: string,
		templateCodeRange: [number, number],
	): Response<ExtractPropsInfo[]>;
	/** Edits in UTF-16 offsets of `fileName`'s source text that add a default import of `incomingFileName`. */
	getDefaultImportEdits(
		fileName: string,
		incomingFileName: string,
	): Response<readonly TextEdit[]>;
	isRefAtPosition(
		fileName: string,
		position: number,
	): Response<boolean>;
	/**
	 * The values that the template or a `v-bind()` in a style reads by the name at `position` of `fileName`'s source text,
	 * where the hover of TypeScript, which shows the binding, does not show them.
	 */
	getReadValue(
		fileName: string,
		position: number,
	): Response<ReadValue>;
	/**
	 * What `name` is for an expression of the template, or of a `v-bind()` in a style, at `position` of `fileName`'s source
	 * text, where a name can stand. `isUnwrapped`: the template unwraps a ref that the variable has.
	 */
	getVariableInfo(
		fileName: string,
		position: number,
		name: string,
		isUnwrapped: boolean,
	): Response<VariableInfo>;
	/**
	 * The properties that the contextual type of the object literal offers whose shorthand property name starts at
	 * `position` of `fileName`'s source text, other than those that the literal sets elsewhere.
	 */
	getObjectLiteralKeys(
		fileName: string,
		position: number,
	): Response<ObjectLiteralKey[]>;
	/**
	 * The literals, and the enums of the enum members, of the type that the code expects of the argument, array
	 * element or property value that is missing at `position` of `fileName`'s source text, right after the token before it.
	 */
	getExpectedValues(
		fileName: string,
		position: number,
	): Response<ExpectedValue[]>;
	/** Whether TypeScript renames the code at `position` of `fileName`'s source text. */
	isRenamedByTypeScript(
		fileName: string,
		position: number,
	): Response<boolean>;
	getComponentDirectives(
		fileName: string,
	): Response<string[]>;
	/** The metadata of the component element that `position` of the template lies in (or after the start of). */
	getComponentMeta(
		fileName: string,
		position: number,
	): Response<import('vue-component-meta').ComponentMeta>;
	getComponentNames(
		fileName: string,
	): Response<string[]>;
	getComponentProps(
		fileName: string,
		position: number,
	): Response<ComponentPropInfo[]>;
	getComponentSlots(
		fileName: string,
	): Response<string[]>;
	/** The attributes of the intrinsic element that `position` of the template lies in (or after the start of). */
	getElementAttrs(
		fileName: string,
		position: number,
	): Response<ComponentPropInfo[]>;
	getElementNames(
		fileName: string,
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
	/** The named value exports of the modules of `fileName`'s project, other than external libraries. */
	getAutoImportValues(
		fileName: string,
	): Response<AutoImportExport[]>;
	/** Edits that import `component`, or any other value export, into the Vue file `fileName` under its `name`. */
	getComponentImportEdits(
		fileName: string,
		component: AutoImportComponent,
	): Response<readonly TextEdit[]>;
	/**
	 * Quick fixes that import, into the Vue file `fileName`, the components named like the tag of the component element
	 * starting at `elementPosition` of the template when that tag resolves to nothing, otherwise the named exports of
	 * the unresolved name at `position` of the file's source text.
	 */
	getImportFixes(
		fileName: string,
		position: number,
		elementPosition: number | undefined,
	): Response<ImportFix[]>;
	/**
	 * The declaration of the component of the element that `position` of the template lies in (or after the start of),
	 * when another file declares it.
	 */
	getComponentDefinition(
		fileName: string,
		position: number,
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
	): Response<string>;
}
