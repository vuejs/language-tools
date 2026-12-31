import type { LanguageServiceContext } from '@volar/language-service';
import type { NodeTypes } from '@vue/compiler-dom';
import type * as CompilerDOM from '@vue/compiler-dom';
import { forEachElementNode, hyphenateTag, type VueVirtualCode } from '@vue/language-core';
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
		for (const prop of node.props) {
			let name: string;
			if (
				prop.type === 7 satisfies NodeTypes.DIRECTIVE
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
	for (const { tag, tagType } of forEachElementNode(ast)) {
		if (
			tagType === 0 satisfies CompilerDOM.ElementTypes.ELEMENT
			|| tagType === 3 satisfies CompilerDOM.ElementTypes.TEMPLATE
		) {
			continue;
		}
		if (tag !== hyphenateTag(tag)) {
			result.add(TagNameCasing.Pascal);
		}
		else {
			result.add(TagNameCasing.Kebab);
		}
	}
	return result;
}
