import type { LanguageServiceContext } from '@volar/language-service';
import type { NodeTypes } from '@vue/compiler-dom';
import type * as CompilerDOM from '@vue/compiler-dom';
import { forEachElementNode, hyphenateTag, isNativeTag, type VueVirtualCode } from '@vue/language-core';
import { capitalize } from '@vue/shared';
import type { URI } from 'vscode-uri';

// By template: the versions of a file have the same one until it is edited.
const tagCasings = new WeakMap<CompilerDOM.RootNode, Set<TagNameCasing>>();
const attrCasings = new WeakMap<CompilerDOM.RootNode, Set<AttrNameCasing>>();

export const enum TagNameCasing {
	Kebab,
	Pascal,
}

export const enum AttrNameCasing {
	Kebab,
	Camel,
}

/**
 * The name of the component in the file `fileName`, without its extension: what can be the name of an import, as TypeScript makes
 * one, from the first ASCII letter on, as the parser takes a tag that begins with something else for text. Empty if nothing is left.
 */
export function toComponentName(fileName: string) {
	return capitalize(
		fileName
			.replace(/[^\p{ID_Continue}$]+(.?)/gu, (_, letter: string) => letter.toUpperCase())
			.replace(/^[^a-z]+/i, ''),
	);
}

/** The tag of the component `name`. In kebab case, `Button` would be the element: only its capital tells the component. */
export function toTag(name: string, casing: TagNameCasing) {
	return casing === TagNameCasing.Kebab && hasKebabCase(name) ? hyphenateTag(name) : name;
}

/** Whether the component `name` can be written in kebab case: not if that is the name of an element, or of one that Vue has of its own. */
function hasKebabCase(name: string) {
	const tag = hyphenateTag(name);
	return !isNativeTag(tag) && tag !== 'slot' && tag !== 'component';
}

export async function getTagNameCasing(context: LanguageServiceContext, uri: URI, root: VueVirtualCode) {
	const config = await context.env.getConfiguration<
		'preferKebabCase' | 'preferPascalCase' | 'alwaysKebabCase' | 'alwaysPascalCase'
	>?.('vue.suggest.componentNameCasing', uri.toString());

	if (config === 'alwaysKebabCase') {
		return TagNameCasing.Kebab;
	}
	if (config === 'alwaysPascalCase') {
		return TagNameCasing.Pascal;
	}

	const detectedCasings = getCasings(root, tagCasings, detectTagCasing);
	if (detectedCasings.size === 1) {
		return detectedCasings.values().next().value!;
	}
	if (config === 'preferKebabCase') {
		return TagNameCasing.Kebab;
	}

	return TagNameCasing.Pascal;
}

export async function getAttrNameCasing(context: LanguageServiceContext, uri: URI, root: VueVirtualCode) {
	const config = await context.env.getConfiguration<
		'preferKebabCase' | 'preferCamelCase' | 'alwaysKebabCase' | 'alwaysCamelCase'
	>?.('vue.suggest.propNameCasing', uri.toString());

	if (config === 'alwaysKebabCase') {
		return AttrNameCasing.Kebab;
	}
	if (config === 'alwaysCamelCase') {
		return AttrNameCasing.Camel;
	}

	const detectedCasings = getCasings(root, attrCasings, detectAttrCasing);
	if (detectedCasings.size === 1) {
		return detectedCasings.values().next().value!;
	}
	if (config === 'preferKebabCase') {
		return AttrNameCasing.Kebab;
	}

	return AttrNameCasing.Camel;
}

function getCasings<T>(
	{ ir }: VueVirtualCode,
	cache: WeakMap<CompilerDOM.RootNode, Set<T>>,
	detect: (ast: CompilerDOM.RootNode) => Set<T>,
) {
	const ast = ir.template?.ast;
	if (!ast) {
		return new Set<T>();
	}
	let casings = cache.get(ast);
	if (!casings) {
		cache.set(ast, casings = detect(ast));
	}
	return casings;
}

function detectAttrCasing(ast: CompilerDOM.RootNode) {
	const result = new Set<AttrNameCasing>();
	for (const node of forEachElementNode(ast)) {
		// Only a prop of a component has a case to choose: an attribute of an element, a slot or
		// event name, and the `aria-`/`data-` fallthrough attributes are kebab by HTML, not by choice.
		if (node.tagType !== 1 satisfies CompilerDOM.ElementTypes.COMPONENT) {
			continue;
		}
		for (const prop of node.props) {
			let name: string;
			if (
				prop.type === 7 satisfies NodeTypes.DIRECTIVE
				&& (prop.name === 'bind' || prop.name === 'model')
				&& prop.arg?.type === 4 satisfies NodeTypes.SIMPLE_EXPRESSION
				&& prop.arg.isStatic
			) {
				name = prop.arg.content;
			}
			else if (prop.type === 6 satisfies NodeTypes.ATTRIBUTE) {
				name = prop.name;
			}
			else {
				continue;
			}
			if (name.startsWith('aria-') || name.startsWith('data-')) {
				continue;
			}
			if (name !== hyphenateTag(name)) {
				result.add(AttrNameCasing.Camel);
			}
			if (name.includes('-')) {
				result.add(AttrNameCasing.Kebab);
			}
		}
	}
	return result;
}

function detectTagCasing(ast: CompilerDOM.RootNode) {
	const result = new Set<TagNameCasing>();
	// of the tags that have two cases to choose from
	const chosen = new Set<TagNameCasing>();
	for (const { tag, tagType } of forEachElementNode(ast)) {
		if (
			tagType === 0 satisfies CompilerDOM.ElementTypes.ELEMENT
			|| tagType === 3 satisfies CompilerDOM.ElementTypes.TEMPLATE
		) {
			continue;
		}
		const casing = tag === hyphenateTag(tag) ? TagNameCasing.Kebab : TagNameCasing.Pascal;
		result.add(casing);
		if (hasKebabCase(tag)) {
			chosen.add(casing);
		}
	}
	// `<Button>` is written so in a file with kebab case, too
	return chosen.has(TagNameCasing.Kebab) && chosen.size === 1 ? chosen : result;
}
