import type * as CompilerDOM from '@vue/compiler-dom';
import { type Piece, rewritePieceText } from 'muggle-string';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { SpanMapKind } from './protocol.js';

/** The node types of the TypeScript 7 AST API, for packages that do not resolve `typescript` to it. */
export type { ts };

/** A file to parse that belongs to no program. */
export interface SourceFileInput {
	fileName: string;
	sourceText: string;
	scriptKind?: ts.ScriptKind;
}

/**
 * The TypeScript 7 AST API with a synchronous parser.
 */
export type TypeScript = typeof import('typescript/ast', { with: { 'resolution-mode': 'import' }}) & {
	createSourceFile(
		fileName: string,
		sourceText: string,
		languageVersion: ts.ScriptTarget,
		setParentNodes?: boolean,
		scriptKind?: ts.ScriptKind,
	): ts.SourceFile;
	/** The syntax trees of `files`, in their order, for one request to the parser. */
	createSourceFiles(files: readonly SourceFileInput[]): ts.SourceFile[];
};

/** The formats that are built in. The plugins can provide others. */
export const builtInFormats = ['sfc', 'vitepress', 'petite-vue'] as const;

export type BuiltInFormat = (typeof builtInFormats)[number];

export function isBuiltInFormat(format: string): format is BuiltInFormat {
	return (builtInFormats as readonly string[]).includes(format);
}

/** The options that follow from the others, which no config sets. */
type DerivedOption = 'isDataAttribute' | 'globalTemplateContext';

/** The Vue compiler options as a config sets them. */
export type RawVueCompilerOptions =
	& Partial<Omit<VueCompilerOptions, DerivedOption | 'target' | 'plugins' | 'macros' | 'composables'>>
	& {
		/** The minor version of Vue, 99 for the latest, or 'auto' for the installed one. */
		target?: 'auto' | 3.3 | 3.4 | 3.5 | 3.6 | 99 | (number & {});
		plugins?: RawPlugin[];
		macros?: Partial<VueCompilerOptions['macros']>;
		composables?: Partial<VueCompilerOptions['composables']>;
	};

export type RawPlugin =
	| string
	| Record<string, any> & {
		name: string;
	};

/** A `plugins` entry of the Vue compiler options, resolved to the module that its `name` names. */
export interface ResolvedVuePlugin {
	/** The `name` of the entry, as written. */
	name: string;
	/** The file that `name` resolves to. */
	file: string;
	/** The `package.json` of the package that `name` names, if `name` is a bare specifier. */
	packageJson?: { file: string; name: string; version: string | undefined };
	/** The entry without its `name`. */
	config: Record<string, any>;
	/** The exports of `file`. */
	module: unknown;
}

/** The `kind` and `features` of the `SpanMapSegment` a generated segment maps by. */
export interface VueCodeMarker {
	/** `SpanMapFeature` bits. */
	features: number;
	/** `SpanMapKind.Verbatim` if omitted. */
	kind?: SpanMapKind;
}

/** The IR of the file, at offsets of the file, or one of its blocks, at offsets of the block's content. */
export type CodeSource = IR | IRBlock;

/** What code is made from. */
export type PieceSource = CodeSource | TemplateSource;

/**
 * The template as the code of its elements has it: what a piece of code is from, with nothing that can be read. An element
 * reads its own text (`TemplateText`), and nothing else of the template, which can be another one in the next version.
 */
export interface TemplateSource {
	readonly [templateSource]: never;
}

declare const templateSource: unique symbol;

/** The text of the template, or of one element of it: that of any other range throws. */
export interface TemplateText {
	lang: string;
	content: Pick<string, 'slice'>;
}

/**
 * A piece of code: new text, which maps nowhere, or the range `start`..`end` of `source`, which maps by its `data`. A
 * range without `text` is a copy of the content of `source` there. `text` maps to the range char by char when it is as
 * long as the range, and as a whole otherwise.
 */
export type CodePiece<Data> = Piece<{ source: CodeSource; data: Data }>;

/** The text of `codes`. */
export function codeToString(codes: readonly CodePiece<unknown>[]): string {
	let text = '';
	for (const code of codes) {
		text += rewritePieceText(code);
	}
	return text;
}

export interface VueCompilerOptions {
	target: number;
	lib: string;
	/** The directory of the declarations that generated code references; the code generator has its own without one. */
	typesRoot: string | undefined;
	/**
	 * Selects the format of every file the plugin receives: a built-in one ('sfc' for a Vue SFC, 'vitepress' for
	 * VitePress markdown, 'petite-vue' for a petite-vue HTML page) or one of the `formats` of a plugin. A host sets it
	 * per `contentMappers` entry, through the entry's `format` option.
	 */
	format: BuiltInFormat | (string & {});
	/** Exposes `globalThis` in the template context, as the templates of `format: 'petite-vue'` read globals directly. */
	globalTemplateContext: boolean;
	jsxSlots: boolean;
	strictCssModules: boolean;
	inferComponentDollarEl: boolean;
	inferComponentDollarRefs: boolean;
	inferTemplateDollarAttrs: boolean;
	inferTemplateDollarEl: boolean;
	inferTemplateDollarRefs: boolean;
	inferTemplateDollarSlots: boolean;
	vapor: boolean;
	resolveStyleClassNames: boolean | 'scoped';
	fallthroughComponentNames: string[];
	dataAttributes: string[];
	isDataAttribute: (name: string) => boolean;
	optionsWrapper: [string, string] | [];
	macros: {
		defineProps: string[];
		defineSlots: string[];
		defineEmits: string[];
		defineExpose: string[];
		defineModel: string[];
		defineOptions: string[];
		withDefaults: string[];
	};
	composables: {
		useAttrs: string[];
		useCssModule: string[];
		useSlots: string[];
		useTemplateRef: string[];
	};
	plugins: ResolvedVuePlugin[];
	/**
	 * Prop that an argument-less `v-model` binds, keyed by tag, or `false` to bind none. Entries override
	 * the built-in rules of native elements, which follow `@vue/compiler-dom`; other tags bind `modelValue`.
	 */
	vModelPropName: Record<string, string | false>;
}

/** An edit of a text: the range `start`..`end` of the old text is replaced by `newText`. */
export interface TextChange {
	start: number;
	end: number;
	newText: string;
}

/** Reads a file into its blocks. */
export interface VueFormat {
	parse(fileName: string, content: string): VueFormatResult | undefined;
	/**
	 * The result for `change`, which keeps the objects of `old` for the blocks that `change` leaves as they are and
	 * does not modify `old`, or `undefined` to have the file parsed again.
	 */
	update?(old: VueFormatResult, change: TextChange): VueFormatResult | undefined;
}

/** The blocks of a file as its format reads them, at offsets of the file. */
export interface VueFormatResult {
	/** The top-level comments of the file, which can set options for it. */
	comments: VueFormatComment[];
	/** Why the file is not read as written; the language service reports every one. */
	errors: CompilerDOM.CompilerError[];
	/** What is not read of a file that has no error; the language service reports every one. */
	warnings?: CompilerDOM.CompilerError[];
	template: VueFormatBlock | undefined;
	script: VueFormatScript | undefined;
	scriptSetup: VueFormatScriptSetup | undefined;
	styles: VueFormatStyle[];
	customBlocks: VueFormatCustomBlock[];
	/**
	 * The scripts that the file writes and the component does not have, as they hold only blanks. No code is read from
	 * them; the editor writes into them.
	 */
	droppedScripts?: VueFormatDroppedScript[];
	/** Whether the file is a Vapor component. */
	vapor?: boolean;
}

/** A block of a file: its `content`, at `offset` in the file. */
export interface VueFormatBlock {
	/** The text of the block: that of the file, but for the `blanks`. */
	content: string;
	/**
	 * The ranges of `content` that the format wrote as blanks, as the text of the file there is not part of the block.
	 * They are in order and do not overlap.
	 */
	blanks?: VueFormatRange[];
	/** The offset of `content` in the file. */
	offset: number;
	lang: string;
	/**
	 * The range of the element that the block is written as, from its start tag to its end tag, if it is one, like
	 * the blocks of an SFC.
	 */
	element?: VueFormatRange;
}

/** A comment of a file: the `content` between its delimiters, at `offset` in the file. */
export interface VueFormatComment {
	content: string;
	offset: number;
}

export interface VueFormatRange {
	start: number;
	end: number;
}

export interface VueFormatScript extends VueFormatBlock {
	/** The file that the component is in, in place of the block. A file with `scriptSetup` has none. */
	src?: IRAttr;
}

export interface VueFormatScriptSetup extends VueFormatBlock {
	generic?: IRAttr;
	/** Whether the block has the `vapor` attribute. */
	vapor?: boolean;
}

export interface VueFormatDroppedScript extends VueFormatBlock {
	/** Whether it is a `<script setup>`. */
	setup: boolean;
}

export interface VueFormatStyle extends VueFormatBlock {
	src?: IRAttr;
	module?: IRAttr;
	scoped?: boolean;
}

export interface VueFormatCustomBlock extends VueFormatBlock {
	type: string;
}

/** The AST of a template block. */
export interface TemplateCompileResult {
	ast: CompilerDOM.RootNode;
	/** The pieces of the HTML that a template language converted the template to (see `TemplateHTML`). */
	html?: Piece[];
	/** Whether the compiler appended `>` to the template to close a tag that it ends in. */
	addedSuffix?: boolean;
}

/** Compiles the content of a template block of one language. */
export type TemplateCompiler = (
	template: string,
	options: CompilerDOM.CompilerOptions,
) => TemplateCompileResult | undefined;

/** How the IR of a Vue file is built: its format, and the compiler of each block language. */
export interface IRPipeline {
	/** The SFC blocks of a file, and the format that read them. */
	parse(fileName: string, content: string): { result: VueFormatResult; format: VueFormat } | undefined;
	/** The AST of a template block, which nothing changes: the next text has its own. */
	compileTemplate(
		lang: string,
		template: string,
		options: CompilerDOM.CompilerOptions,
	): TemplateCompileResult | undefined;
	compileScript(lang: string, script: string): ts.SourceFile | undefined;
	compileStyle(lang: string, style: string): Pick<IRStyle, 'bindings' | 'classNames'>;
}

/**
 * The exports of a `plugins` entry's module. Each export is read by the consumers of its mode alone, so a
 * plugin takes part in a mode by exporting its key.
 */
export interface VuePluginModule {
	/** Changes how the IR is built, so every IR builder reads it: this Content Mapper, other Content Mappers built on its IR, and the language server. */
	ir?: VueIRPlugin | ((ctx: VuePluginContext) => VueIRPlugin);
	/** Contributions to the TS code that `@vue/content-mapper` generates, which defines and reads it alone (`VueCodegenPlugin`). */
	codegen?: unknown;
}

export interface VuePluginContext {
	/** The `plugins` entry without its `name`. */
	config: Record<string, any>;
	vueCompilerOptions: Readonly<VueCompilerOptions>;
}

/**
 * The HTML that a template language converts a template to, as pieces of the template. The host compiles their text,
 * and gives every location of the AST and of the compiler's errors and warnings the offsets of the template that the
 * ranges give, an offset into a range the offset of the template as far into it, up to its end:
 * - an offset of the HTML that several ranges cover gets the greatest of their template offsets;
 * - an offset that no range covers has no source and gets -1, which consumers skip rather than move to an offset nearby;
 * - a location of which only one end has a source has none: both of its ends get -1.
 */
export interface TemplateHTML {
	pieces: Piece[];
	/**
	 * Whether an error of the compiler, at offsets of `html`, the text of the pieces, comes from the conversion rather
	 * than the template, so that it is not reported.
	 */
	ignoreError?(error: CompilerDOM.CompilerError, html: string): boolean;
}

/**
 * Contributions to the IR. A format or template language belongs to the one plugin that provides its key; a key of
 * a built-in, or of an earlier plugin, fails to load.
 */
export interface VueIRPlugin {
	/** Formats that `vueCompilerOptions.format` selects by name, besides the `builtInFormats`. */
	formats?: Record<string, VueFormat>;
	/** Converters of template languages to HTML, besides the built-in 'html' and 'md'. */
	templateCompilers?: Record<string, (source: string) => TemplateHTML | undefined>;
	/** Applied in `plugins` order to the options of every template compiler. */
	resolveTemplateCompilerOptions?(options: CompilerDOM.CompilerOptions): CompilerDOM.CompilerOptions;
	/** Calls to read as a macro of the key, e.g. `{ defineProps: ['$defineProps'] }`, added to `vueCompilerOptions.macros`. */
	macros?: Partial<VueCompilerOptions['macros']>;
}

/** Why a `plugins` entry, a part of it or the `format`, has no effect. */
export interface VuePluginError {
	/** The `name` of the entry, if the error is about one. */
	plugin?: string;
	message: string;
}

export interface IR {
	content: string;
	/** The `comments` of the format. */
	comments: readonly VueFormatComment[];
	/** The `errors` of the format. */
	errors: readonly CompilerDOM.CompilerError[];
	/** The `warnings` of the format. */
	warnings: readonly CompilerDOM.CompilerError[];
	template: IRTemplate | undefined;
	script: IRScript | undefined;
	scriptSetup: IRScriptSetup | undefined;
	styles: readonly IRStyle[];
	customBlocks: readonly IRCustomBlock[];
	/** The `droppedScripts` of the format. */
	droppedScripts: readonly IRDroppedScript[];
	/** The `vapor` of the format. */
	vapor: boolean;
}

/** An attribute without a value, or the value at its offset in the file. */
export type IRAttr = true | {
	text: string;
	offset: number;
};

export interface IRBlock extends Omit<VueFormatBlock, 'element'> {
	name: string;
	element: VueFormatRange | undefined;
	/**
	 * The pieces of the HTML that the compiler reads in place of `content`, if a template language converts it (see
	 * `TemplateHTML`).
	 */
	html?: Piece[];
}

export interface IRTemplate extends IRBlock {
	ast: CompilerDOM.RootNode | undefined;
	errors: CompilerDOM.CompilerError[];
	warnings: CompilerDOM.CompilerError[];
}

export interface IRScript extends IRBlock {
	src: IRAttr | undefined;
	ast: ts.SourceFile;
}

export interface IRScriptSetup extends IRBlock {
	generic: IRAttr | undefined;
	/** Whether the block has the `vapor` attribute. */
	vapor: boolean;
	ast: ts.SourceFile;
}

export interface IRDroppedScript extends IRBlock {
	setup: boolean;
}

export interface IRStyle extends IRBlock {
	src: IRAttr | undefined;
	module: IRAttr | undefined;
	scoped: boolean;
	bindings: {
		text: string;
		offset: number;
	}[];
	classNames: {
		/** The name of the class, which a template refers to: `md:flex` for `.md\:flex`. */
		name: string;
		/** The name as the style writes it, with the dot before it and its escapes. */
		text: string;
		offset: number;
	}[];
}

export interface IRCustomBlock extends IRBlock {
	type: string;
}

export interface TextRange<Node extends ts.Node = ts.Node> {
	node: Node;
	start: number;
	end: number;
}
