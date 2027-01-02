export * from '@volar/language-service';
export * from './lib/languagePlugin.js';
export type { ScriptFormatSettings, ScriptFormatter } from './lib/plugins/typescriptFormat.js';
export * from './lib/virtualCode/index.js';

import { create as createJsonPlugin } from 'volar-service-json';
import { create as createPugFormatPlugin } from 'volar-service-pug-beautify';
import { create as createVueAutoDotValuePlugin } from './lib/plugins/autoInsertDotValue.js';
import { create as createVueAutoSpacePlugin } from './lib/plugins/autoInsertSpace.js';
import { create as createVueCompilerDomErrorsPlugin } from './lib/plugins/compilerDomErrors.js';
import { create as createVueComponentDefinitionPlugin } from './lib/plugins/componentDefinition.js';
import { create as createCssPlugin } from './lib/plugins/css.js';
import { create as createVueDirectiveCommentsPlugin } from './lib/plugins/directiveComments.js';
import { create as createVueDocumentDropPlugin } from './lib/plugins/documentDrop.js';
import { create as createVueEmmetPlugin } from './lib/plugins/emmet.js';
import { create as createVueEventHoverPlugin } from './lib/plugins/eventHover.js';
import { create as createVueExtractFilePlugin } from './lib/plugins/extractFile.js';
import { create as createVueFormatPerBlockPlugin } from './lib/plugins/formatPerBlock.js';
import { create as createVueInlayHintsPlugin } from './lib/plugins/inlayHints.js';
import { create as createVueMissingPropsHintsPlugin } from './lib/plugins/missingPropsHints.js';
import { create as createVueScopedClassCompletionPlugin } from './lib/plugins/scopedClassCompletion.js';
import { create as createVueScopedClassLinksPlugin } from './lib/plugins/scopedClassLinks.js';
import { create as createVueScriptFoldingPlugin } from './lib/plugins/scriptFolding.js';
import { create as createVueScriptOutlinePlugin } from './lib/plugins/scriptOutline.js';
import { create as createVueSfcPlugin } from './lib/plugins/sfc.js';
import { create as createVueSuggestDefineAssignmentPlugin } from './lib/plugins/suggestDefineAssignment.js';
import { create as createVueTemplatePlugin } from './lib/plugins/template.js';
import { create as createVueTemplateExpressionsPlugin } from './lib/plugins/templateExpressions.js';
import { create as createVueTemplateImportFixPlugin } from './lib/plugins/templateImportFix.js';
import { create as createVueTemplateReadHoverPlugin } from './lib/plugins/templateReadHover.js';
import { create as createVueTemplateRefLinksPlugin } from './lib/plugins/templateRefLinks.js';
import { create as createTypeScriptFormatPlugin, type ScriptFormatter } from './lib/plugins/typescriptFormat.js';
import type { Requests } from './lib/requests.js';

const noop = () => {};

export function createVueLanguageServicePlugins(
	client = new Proxy({} as Requests, {
		get() {
			return noop;
		},
	}),
	scriptFormatter?: ScriptFormatter,
) {
	return [
		createJsonPlugin(),
		createPugFormatPlugin(),
		createVueFormatPerBlockPlugin(),
		createVueAutoSpacePlugin(),
		createVueCompilerDomErrorsPlugin(),
		createVueDirectiveCommentsPlugin(),
		createVueScopedClassCompletionPlugin(),
		createVueScopedClassLinksPlugin(),
		createVueSfcPlugin(),
		createVueTemplateRefLinksPlugin(),
		createVueEmmetPlugin(),

		// TS related plugins
		createVueSuggestDefineAssignmentPlugin(),
		createVueScriptOutlinePlugin(),
		createVueScriptFoldingPlugin(),
		...scriptFormatter ? [createTypeScriptFormatPlugin(scriptFormatter)] : [],
		createVueInlayHintsPlugin(),

		// type aware plugins
		createVueTemplateReadHoverPlugin(client),
		createVueEventHoverPlugin(client),
		createCssPlugin(client),
		createVueAutoDotValuePlugin(client),
		createVueDocumentDropPlugin(client),
		createVueExtractFilePlugin(client),
		createVueMissingPropsHintsPlugin(client),
		createVueComponentDefinitionPlugin(client),
		createVueTemplateImportFixPlugin(client),
		createVueTemplatePlugin('html', client),
		createVueTemplatePlugin('jade', client),
		// after the template plugins, whose completion takes precedence
		createVueTemplateExpressionsPlugin(client),
	];
}
