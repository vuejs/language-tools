export interface InitializeParams {
	locale?: string;
	positionEncodings: PositionEncoding[];
}

export interface InitializeResult {
	positionEncoding: PositionEncoding;
	diagnosticSource: string;
}

export interface OpenProjectParams {
	configFileName: string;
	projectHandle: string;
	options?: MapperOptions;
	compilerOptions: Record<string, unknown>;
}

export interface OpenProjectResult {
	configIdentity: string;
	watchedFiles?: string[];
	optionDiagnostics?: OptionDiagnostic[];
}

export interface OptionDiagnostic {
	/** Property path into the mapper entry's `options` object. */
	path: (string | number)[];
	messageText: string;
	code: number;
}

export interface CloseProjectParams {
	projectHandle: string;
}

export interface TransformParams {
	fileName: string;
	content: string;
	projectHandle: string;
}

export interface TransformResult {
	text: string;
	extension: VirtualExtension;
	mappings: SpanMapping[];
	diagnosticDirectives?: DiagnosticDirectives;
	/**
	 * Errors of the mapper itself, at positions of the original file. TypeScript takes them as it takes syntax errors:
	 * it reports no type errors of the project as long as there is one.
	 */
	diagnostics?: TransformDiagnostic[];
}

export interface TransformDiagnostic {
	messageText: string;
	start: number;
	length: number;
	code: number;
}

export interface MapperOptions {
	languageFeatures?: boolean;
	/** 'sfc', 'vitepress', 'petite-vue' or a format of a plugin. */
	format?: string;
	[option: string]: unknown;
}

export interface DiagnosticDirectives {
	unusedExpectDirectiveDiagnostics: UnusedExpectDirectiveDiagnostic[];
	directives: DiagnosticDirectiveMapping[];
}

export interface UnusedExpectDirectiveDiagnostic {
	code: number;
	messageText: string;
}

/** The diagnostic directive policies of the Content Mapper protocol of TypeScript 7.1. */
export enum DiagnosticDirectivePolicy {
	Ignore,
	Expect,
}

/** A diagnostic directive of the Content Mapper protocol of TypeScript 7.1. */
export type DiagnosticDirectiveMapping = [
	originalStart: number,
	originalLength: number,
	virtualStart: number,
	virtualEnd: number,
	policy: DiagnosticDirectivePolicy,
	unusedExpectDirectiveIndex?: number,
];

export type PositionEncoding = 'utf-8' | 'utf-16';
export type VirtualExtension =
	| '.js'
	| '.jsx'
	| '.mjs'
	| '.cjs'
	| '.ts'
	| '.tsx'
	| '.mts'
	| '.cts'
	| '.json';

/** A span map segment as a content mapper returns it to TS 7.1. */
export type SpanMapping = [
	virtualStart: number,
	virtualLength: number,
	originalStart: number,
	originalLength: number,
	kind: SpanMapKind,
	features: number,
];

/**
 * The span map kinds of the Content Mapper protocol of TypeScript 7.1, as `SpanMapKind` of `typescript/ast`
 * declares them. The values are part of the protocol: they are declared here because the mapper writes them where
 * no `typescript` package may resolve, as in a bundle that leaves it out.
 */
export enum SpanMapKind {
	Verbatim = 0,
	Atom = 1,
	Alias = 2,
}

/** The span map features of the Content Mapper protocol of TypeScript 7.1, as `SpanMapFeature` of `typescript/ast`. */
export enum SpanMapFeature {
	Hover = 1,
	SignatureHelp = 2,
	Completion = 4,
	Definition = 8,
	TypeDefinition = 16,
	Implementation = 32,
	References = 64,
	DocumentHighlights = 128,
	Rename = 256,
	CallHierarchy = 512,
	CodeActions = 1024,
	Formatting = 2048,
	InlayHints = 4096,
	SemanticTokens = 8192,
	FoldingRanges = 16384,
	SelectionRanges = 32768,
	LinkedEditing = 65536,
	AutoInsert = 131072,
	DocumentSymbols = 262144,
	CodeLens = 524288,
	None = 0,
	All = 1048575,
}
