import type { CodeAction, LanguageServicePlugin } from '@volar/language-service';
import { embeddedCodeIds } from '../virtualCode/index.js';
import { getComponentTagAt, resolveEmbeddedCode } from '../virtualCodeQueries.js';

export function create(
	{ getImportFixes }: import('../requests.js').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-template-import-fix',
		capabilities: {
			codeActionProvider: {
				codeActionKinds: ['quickfix'],
			},
		},
		create(context) {
			return {
				async provideCodeActions(document, range, ctx) {
					if (ctx.only && !ctx.only.some(kind => kind === 'quickfix' || kind.startsWith('quickfix.'))) {
						return;
					}
					const info = resolveEmbeddedCode(context, document);
					const template = info?.root.ir.template;
					if (info?.code.id !== embeddedCodeIds.template || !template) {
						return;
					}
					const offset = document.offsetAt(range.start);
					const tag = getComponentTagAt(template, offset);
					const fixes = await getImportFixes(
						info.root.fileName,
						template.offset + offset,
						tag?.element.loc.start.offset,
						info.root,
					);
					if (!fixes?.length) {
						return;
					}
					const sfcDocument = context.documents.get(info.script.id, info.script.languageId, info.script.snapshot);
					return fixes.map((fix): CodeAction => ({
						title: fix.title,
						kind: 'quickfix',
						edit: {
							changes: {
								[sfcDocument.uri]: fix.edits.map(edit => ({
									range: {
										start: sfcDocument.positionAt(edit.pos),
										end: sfcDocument.positionAt(edit.end),
									},
									newText: edit.newText,
								})),
							},
						},
					}));
				},
			};
		},
	};
}
