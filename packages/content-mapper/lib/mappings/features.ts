import { SpanMapFeature } from '../protocol.js';

export const completionFeatures = SpanMapFeature.Completion
	| SpanMapFeature.AutoInsert;

/** The type information features of a name, without semantic tokens. */
export const semanticFeatures = SpanMapFeature.Hover;

/**
 * The hint before an argument and the signature of the call around an expression are of the start of the code that reads
 * the expression (`generateIdentifier`), not of a name in it. TypeScript repeats a hint for each mapped piece of the call
 * until microsoft/TypeScript#64050 is fixed.
 */
export const placeFeatures = SpanMapFeature.SignatureHelp
	| SpanMapFeature.InlayHints;

export const navigationFeatures = SpanMapFeature.Definition
	| SpanMapFeature.TypeDefinition
	| SpanMapFeature.Implementation
	| SpanMapFeature.References
	| SpanMapFeature.DocumentHighlights
	| SpanMapFeature.Rename
	| SpanMapFeature.CallHierarchy
	| SpanMapFeature.CodeActions
	| SpanMapFeature.LinkedEditing;

/** The features of generated script code. */
export const scriptFeatures = completionFeatures
	| semanticFeatures
	| placeFeatures
	| SpanMapFeature.SemanticTokens
	| navigationFeatures;

/** The features of the user's code of a script block. The Vue language server gives its folds and its outline. */
export const scriptBlockFeatures = scriptFeatures | SpanMapFeature.SelectionRanges;

/** Every protocol feature; the other bits of a mapping are Vue's own. */
export const allFeatures = scriptFeatures
	| SpanMapFeature.Formatting
	| SpanMapFeature.FoldingRanges
	| SpanMapFeature.SelectionRanges
	| SpanMapFeature.DocumentSymbols
	| SpanMapFeature.CodeLens;
