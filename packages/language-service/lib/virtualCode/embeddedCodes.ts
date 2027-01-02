import type { VirtualCode } from '@volar/language-service';
import { codeToString, type IR, type TypeScript } from '@vue/content-mapper';
import { computed } from 'alien-signals';
import { buildMappings } from './codeMappings.js';
import { getCustomBlockDocuments } from './customBlocks.js';
import type { EmbeddedDocument } from './embeddedDocument.js';
import { getTemplateInlineCssDocument } from './inlineCss.js';
import { getTemplateInlineTsDocuments } from './inlineTs.js';
import { getRootTagsDocument } from './rootTags.js';
import { getScriptDocuments } from './scripts.js';
import { getStyleDocuments } from './styles.js';
import { getTemplateDocument } from './template.js';

/** A virtual code that the ones embedded in it are added to. */
interface OpenVirtualCode extends VirtualCode {
	embeddedCodes: OpenVirtualCode[];
}

/**
 * The embedded documents of a file for the language service, like the template or a style block. They never reach
 * TypeScript: the TypeScript code of a file is generated from its IR alone.
 *
 * `root_tags` holds the document of each block. The template document holds the inline CSS and TypeScript of the
 * template, which `root_tags` holds instead for a markdown template, and which are top-level for a template
 * language that has no template document.
 */
export function useEmbeddedCodes(ts: TypeScript, ir: IR) {
	const getRootTags = useDocuments(ir, () => [getRootTagsDocument(ir)]);
	const getTemplateInlineCss = useDocuments(ir, () => optional(getTemplateInlineCssDocument(ir)));
	const getTemplateInlineTs = useDocuments(ir, () => getTemplateInlineTsDocuments(ts, ir));
	const getStyles = useDocuments(ir, () => getStyleDocuments(ir));
	const getCustomBlocks = useDocuments(ir, () => getCustomBlockDocuments(ir));
	const getScripts = useDocuments(ir, () => getScriptDocuments(ir));
	const getTemplate = useDocuments(ir, () => optional(getTemplateDocument(ir)));
	const isMarkdownTemplate = computed(() => ir.template?.lang === 'md');

	return computed<VirtualCode[]>(() => {
		const [rootTags] = getRootTags();
		const [template] = getTemplate();
		const templateInlineCodes = [...getTemplateInlineCss(), ...getTemplateInlineTs()].map(toVirtualCode);
		const blockCodes = [...getStyles(), ...getCustomBlocks(), ...getScripts()].map(toVirtualCode);
		const result = [toVirtualCode(rootTags!)];

		if (isMarkdownTemplate()) {
			result[0]!.embeddedCodes.push(...templateInlineCodes);
		}
		if (template) {
			const templateCode = toVirtualCode(template);
			if (!isMarkdownTemplate()) {
				templateCode.embeddedCodes.push(...templateInlineCodes);
			}
			blockCodes.push(templateCode);
		}
		else if (!isMarkdownTemplate()) {
			result.push(...templateInlineCodes);
		}
		result[0]!.embeddedCodes.push(...blockCodes);

		return result;
	});
}

function optional<T>(value: T | undefined) {
	return value ? [value] : [];
}

/** A copy of `code` to add others to. */
function toVirtualCode(code: OpenVirtualCode): OpenVirtualCode {
	return { ...code, embeddedCodes: code.embeddedCodes.map(toVirtualCode) };
}

function useDocuments(ir: IR, getDocuments: () => EmbeddedDocument[]) {
	return computed<OpenVirtualCode[]>(() => {
		try {
			return resolveDocuments(getDocuments());
		}
		catch (e) {
			console.error(e);
			return [];
		}
	});

	function resolveDocuments(documents: EmbeddedDocument[]): OpenVirtualCode[] {
		return documents.map(({ id, lang, content, children = [] }) => ({
			id,
			languageId: resolveCommonLanguageId(lang),
			text: codeToString(content),
			mappings: buildMappings(ir, content),
			embeddedCodes: resolveDocuments(children),
		}));
	}
}

function resolveCommonLanguageId(lang: string) {
	switch (lang) {
		case 'js':
			return 'javascript';
		case 'cjs':
			return 'javascript';
		case 'mjs':
			return 'javascript';
		case 'ts':
			return 'typescript';
		case 'cts':
			return 'typescript';
		case 'mts':
			return 'typescript';
		case 'jsx':
			return 'javascriptreact';
		case 'tsx':
			return 'typescriptreact';
		case 'pug':
			return 'jade';
		case 'md':
			return 'markdown';
	}
	return lang;
}
