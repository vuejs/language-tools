import type { LanguageServicePlugin, LocationLink } from '@volar/language-service';
import { URI } from 'vscode-uri';
import { embeddedCodeIds } from '../virtualCode/index.js';
import { getComponentListenerAt, getComponentTagAt, resolveEmbeddedCode } from '../virtualCodeQueries.js';

/**
 * Leads to the declarations that the TypeScript language server does not reach from a template:
 * - of a component in another file from its tag, e.g. the Vue file of a global component, where TypeScript stops at its
 *   registration;
 * - of an event from a listener, where the component does not declare it by a property that its type keeps, e.g. by the
 *   call signatures of `defineEmits` or by an array of names.
 */
export function create(
	{ getComponentDefinition, getEventDefinitions }: import('../requests.js').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-component-definition',
		capabilities: {
			definitionProvider: true,
		},
		create(context) {
			return {
				async provideDefinition(document, position) {
					const info = resolveEmbeddedCode(context, document);
					const template = info?.root.ir.template;
					if (info?.code?.id !== embeddedCodeIds.template || !template) {
						return;
					}
					const { fileName } = info.root;
					const offset = document.offsetAt(position);
					const tag = getComponentTagAt(template, offset);
					if (tag) {
						const definition = await getComponentDefinition(fileName, tag.element.loc.start.offset, info.root);
						return definition && [toLink(tag, definition)];
					}
					const listener = getComponentListenerAt(template, offset);
					if (listener) {
						const { element, start, name } = listener;
						const definitions = await getEventDefinitions(fileName, element.loc.start.offset, start, name, info.root);
						return definitions?.map(definition => toLink(listener, definition));
					}

					function toLink(
						origin: { start: number; end: number },
						{ fileName, range }: import('../requests.js').DefinitionLocation,
					): LocationLink {
						return {
							originSelectionRange: {
								start: document.positionAt(origin.start),
								end: document.positionAt(origin.end),
							},
							targetUri: URI.file(fileName).toString(),
							targetRange: range,
							targetSelectionRange: range,
						};
					}
				},
			};
		},
	};
}
