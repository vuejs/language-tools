import type {
	EmbeddedCodeFormattingOptions,
	FormattingOptions,
	LanguageServiceContext,
	LanguageServicePlugin,
	Position,
	Range,
	TextDocument,
	TextEdit,
} from '@volar/language-service';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

/** The `js/ts.format.*` settings of TypeScript, and the indent of the whole text in columns. */
export interface ScriptFormatSettings {
	[name: string]: unknown;
	baseIndentSize: number;
}

/** Formats a JavaScript or TypeScript text of its own, which belongs to no project. */
export interface ScriptFormatter {
	formatRange(
		document: TextDocument,
		range: Range,
		options: FormattingOptions,
		settings: ScriptFormatSettings,
	): Promise<TextEdit[]>;
	formatOnType(
		document: TextDocument,
		position: Position,
		key: string,
		options: FormattingOptions,
		settings: ScriptFormatSettings,
	): Promise<TextEdit[]>;
}

/** The name that the settings of a language have, by language id. */
const configurationSections: Record<string, string> = {
	javascript: 'javascript',
	javascriptreact: 'javascript',
	typescript: 'typescript',
	typescriptreact: 'typescript',
};

/** Formats the script blocks, and the template expressions, which are each wrapped into a TypeScript statement. */
export function create(formatter: ScriptFormatter): LanguageServicePlugin {
	return {
		name: 'vue-typescript-format',
		capabilities: {
			documentFormattingProvider: true,
			documentOnTypeFormattingProvider: {
				// https://github.com/microsoft/vscode/blob/ce119308e8fd4cd3f992d42b297588e7abe33a0c/extensions/typescript-language-features/src/languageFeatures/formatting.ts#L99
				triggerCharacters: [';', '}', '\n'],
			},
		},
		create(context) {
			return {
				async provideDocumentFormattingEdits(document, range, options, codeOptions) {
					const settings = await getSettings(context, document, options, codeOptions);
					const edits = settings && await formatter.formatRange(document, range, options, settings);
					return resolveEmbeddedCode(context, document)?.root.vueCompilerOptions.format === 'petite-vue'
						? edits?.filter(edit => !isBesideTag(document, edit))
						: edits;
				},
				async provideOnTypeFormattingEdits(document, position, key, options, codeOptions) {
					const settings = await getSettings(context, document, options, codeOptions);
					return settings && formatter.formatOnType(document, position, key, options, settings);
				},
			};
		},
	};
}

/**
 * Whether an edit is on the line of a tag of the script, in front of the code or behind it. TypeScript indents a first line as the
 * others, and leaves nothing of a blank last one, but in an HTML page that is the indentation of the closing tag.
 */
function isBesideTag(document: TextDocument, { range }: TextEdit) {
	const text = document.getText();
	return /^[ \t]*$/.test(text.slice(0, document.offsetAt(range.end)))
		|| /^[ \t]*$/.test(text.slice(document.offsetAt(range.start)));
}

/** Undefined for a document that is not a script, or whose formatting the user turned off. */
async function getSettings(
	context: LanguageServiceContext,
	document: TextDocument,
	options: FormattingOptions,
	codeOptions: EmbeddedCodeFormattingOptions | undefined,
): Promise<ScriptFormatSettings | undefined> {
	const section = configurationSections[document.languageId];
	if (!section) {
		return;
	}
	const [languageSettings, settings] = await Promise.all([
		context.env.getConfiguration<Record<string, unknown>>?.(`${section}.format`),
		context.env.getConfiguration<Record<string, unknown>>?.('js/ts.format'),
	]);
	if ((settings?.enabled ?? languageSettings?.enable) === false) {
		return;
	}
	return {
		// the defaults of VS Code where TypeScript 7 has others, for the editors without these settings
		insertSpaceAfterFunctionKeywordForAnonymousFunctions: true,
		insertSpaceAfterOpeningAndBeforeClosingEmptyBraces: true,
		// the settings per language are the deprecated form of the unified ones
		...languageSettings,
		...settings,
		baseIndentSize: (codeOptions?.initialIndentLevel ?? 0) * options.tabSize,
	};
}
