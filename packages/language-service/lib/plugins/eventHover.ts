import type { LanguageServicePlugin } from '@volar/language-service';
import { embeddedCodeIds } from '../virtualCode/index.js';
import { getComponentListenerAt, resolveEmbeddedCode } from '../virtualCodeQueries.js';

/**
 * Shows, on a listener of a component, the documentation of the event where the component declares it. TypeScript's own
 * hover shows the type of the listener, whose documentation it has only from an `on*` prop.
 */
export function create(
	{ getEventDescription }: import('../requests.js').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-event-hover',
		capabilities: {
			hoverProvider: true,
		},
		create(context) {
			return {
				async provideHover(document, position) {
					const info = resolveEmbeddedCode(context, document);
					const template = info?.root.ir.template;
					if (info?.code?.id !== embeddedCodeIds.template || !template) {
						return;
					}
					const listener = getComponentListenerAt(template, document.offsetAt(position));
					if (!listener) {
						return;
					}
					const { element, start, end, name } = listener;
					const value = await getEventDescription(
						info.root.fileName,
						element.loc.start.offset,
						start,
						name,
						info.root,
					);
					return value
						? {
							contents: { kind: 'markdown', value },
							range: { start: document.positionAt(start), end: document.positionAt(end) },
						}
						: undefined;
				},
			};
		},
	};
}
