export type {
	VueCodegenCode,
	VueCodegenContext,
	VueCodegenData,
	VueCodegenDeclaration,
	VueCodegenExports,
	VueCodegenFile,
	VueCodegenFilePlugin,
	VueCodegenPiece,
	VueCodegenPlugin,
	VueCodegenSlice,
	VueCodegenSlotCode,
	VueCodegenTemplate,
	VueCodegenWriter,
	VueCodegenWriters,
} from './lib/codegen/plugin.js';
export * from './lib/protocol.js';

export * from './lib/formats/parseSfc.js';
export { getImportPlace } from './lib/importPlaces.js';
export * from './lib/ir/irPipeline.js';
export * from './lib/ir/vueSource.js';
export {
	allFeatures,
	completionFeatures,
	navigationFeatures,
	placeFeatures,
	scriptFeatures,
	semanticFeatures,
} from './lib/mappings/features.js';
export * from './lib/mappings/resolveCodeOffsets.js';
export * from './lib/names.js';
export { type CommentOptionWarning, getCommentOptionWarnings } from './lib/options/commentOptions.js';
export * from './lib/options/compilerOptions.js';
export * from './lib/script/bindingPatterns.js';
export * from './lib/script/scriptRanges.js';
export * from './lib/script/scriptSetupRanges.js';
export { escapeCssName, hasManyStringForms } from './lib/style/cssNames.js';
export * from './lib/style/scopedClassReferences.js';
export * from './lib/template/compileTemplate.js';
export * from './lib/template/elements.js';
export * from './lib/template/forEachTemplateNode.js';
export * from './lib/template/templateExpressions.js';
export * from './lib/template/templateScope.js';
export * from './lib/types.js';
export * from './lib/typescript/nodes.js';

export { createScriptAnalysis, getScriptLang, type ScriptAnalysis } from './lib/ir/scriptAnalysis.js';
