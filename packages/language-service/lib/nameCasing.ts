import type { LanguageServiceContext } from '@volar/language-service';
import type { NodeTypes } from '@vue/compiler-dom';
import type * as CompilerDOM from '@vue/compiler-dom';
import { forEachElementNode, hyphenateTag, isNativeTag } from '@vue/content-mapper';
import { camelize, capitalize } from '@vue/shared';
import type { URI } from 'vscode-uri';
import type { VueVirtualCode } from './virtualCode/index.js';

// By template: the versions of a file have the same one until it is edited.
const tagCasings = new WeakMap<CompilerDOM.RootNode, Set<TagNameCasing>>();
const attrCasings = new WeakMap<CompilerDOM.RootNode, Set<AttrNameCasing>>();
const eventCasings = new WeakMap<CompilerDOM.RootNode, Set<AttrNameCasing>>();

export const enum TagNameCasing {
	Kebab,
	Pascal,
}

export const enum AttrNameCasing {
	Kebab,
	Camel,
}

/**
 * The name that a tag gets from `name`, the one that TypeScript gives to a default export after its declaration or its file: from the
 * first ASCII letter on, as the parser takes a tag that begins with something else for text, and with a capital, as one that begins with
 * a lowercase letter is that of an element. Empty if nothing is left.
 */
export function toTagName(name: string) {
	return capitalize(camelize(name.replace(/^[^a-z]+/i, '')));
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

export function getAttrNameCasing(context: LanguageServiceContext, uri: URI, root: VueVirtualCode) {
	return getNameCasing(context, uri, [
		() => getCasings(root, attrCasings, detectAttrCasing),
	]);
}

/**
 * The case of the events of the file, which can be another than that of its props: `<Comp :fooBar="1" @my-event="f" />`.
 * Without a sign of it, that of the props.
 */
export function getEventNameCasing(context: LanguageServiceContext, uri: URI, root: VueVirtualCode) {
	return getNameCasing(context, uri, [
		() => getCasings(root, eventCasings, detectEventCasing),
		() => getCasings(root, attrCasings, detectAttrCasing),
	]);
}

async function getNameCasing(context: LanguageServiceContext, uri: URI, signs: (() => Set<AttrNameCasing>)[]) {
	const config = await context.env.getConfiguration<
		'preferKebabCase' | 'preferCamelCase' | 'alwaysKebabCase' | 'alwaysCamelCase'
	>?.('vue.suggest.propNameCasing', uri.toString());

	if (config === 'alwaysKebabCase') {
		return AttrNameCasing.Kebab;
	}
	if (config === 'alwaysCamelCase') {
		return AttrNameCasing.Camel;
	}

	for (const getSigns of signs) {
		const detectedCasings = getSigns();
		if (detectedCasings.size === 1) {
			return detectedCasings.values().next().value!;
		}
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
	return detectCasing(ast, prop => {
		const name = prop.type === 6 satisfies NodeTypes.ATTRIBUTE
			? prop.name
			: getStaticArg(prop, ['bind', 'model']);
		// kebab by HTML, not by choice
		return name?.startsWith('aria-') || name?.startsWith('data-') ? undefined : name;
	});
}

function detectEventCasing(ast: CompilerDOM.RootNode) {
	return detectCasing(ast, prop => getStaticArg(prop, ['on']));
}

function getStaticArg(prop: CompilerDOM.AttributeNode | CompilerDOM.DirectiveNode, directives: string[]) {
	if (
		prop.type === 7 satisfies NodeTypes.DIRECTIVE
		&& directives.includes(prop.name)
		&& prop.arg?.type === 4 satisfies NodeTypes.SIMPLE_EXPRESSION
		&& prop.arg.isStatic
	) {
		return prop.arg.content;
	}
}

function detectCasing(
	ast: CompilerDOM.RootNode,
	getName: (prop: CompilerDOM.AttributeNode | CompilerDOM.DirectiveNode) => string | undefined,
) {
	const result = new Set<AttrNameCasing>();
	for (const node of forEachElementNode(ast)) {
		// Only the names of a component have a case to choose: an element has each of its attributes and events by one name.
		if (node.tagType !== 1 satisfies CompilerDOM.ElementTypes.COMPONENT) {
			continue;
		}
		for (const prop of node.props) {
			const name = getName(prop);
			if (!name) {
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
