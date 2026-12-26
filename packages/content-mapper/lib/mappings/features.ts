import { SpanMapFeature } from '../protocol.js';

export const completionFeatures = SpanMapFeature.Completion
	| SpanMapFeature.AutoInsert;

/** The type information features, without semantic tokens. */
export const semanticFeatures = SpanMapFeature.Hover
	| SpanMapFeature.SignatureHelp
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
	| SpanMapFeature.SemanticTokens
	| navigationFeatures;

/** The features of the user's code of a script block: those of generated script code, and its structure. */
export const scriptBlockFeatures = scriptFeatures
	| SpanMapFeature.FoldingRanges
	| SpanMapFeature.SelectionRanges;

/** Every protocol feature; the other bits of a mapping are Vue's own. */
export const allFeatures = scriptFeatures
	| SpanMapFeature.Formatting
	| SpanMapFeature.FoldingRanges
	| SpanMapFeature.SelectionRanges
	| SpanMapFeature.DocumentSymbols
	| SpanMapFeature.CodeLens;
