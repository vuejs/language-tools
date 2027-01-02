import * as CompilerDOM from '@vue/compiler-dom';
import { hyphenate, isHTMLTag, isMathMLTag, isSVGTag } from '@vue/shared';
import type { VueCompilerOptions } from '../types.js';

export function normalizeAttributeValue(node: CompilerDOM.TextNode) {
	const { source, start } = node.loc;
	if (
		(source.startsWith('"') && source.endsWith('"'))
		|| (source.startsWith("'") && source.endsWith("'"))
	) {
		return [source.slice(1, -1), start.offset + 1] as const;
	}
	return [source, start.offset] as const;
}

/**
 * The expression of a dynamic argument like `:[name]`, at the offset after its `[`. It is read from the source as the
 * parser reads it, from inside the brackets, a closing one missing too, as while it is typed: the transforms rewrite
 * `content` (`v-bind` appends `|| ""`).
 */
export function getDynamicArgExpression(arg: CompilerDOM.SimpleExpressionNode) {
	return arg.loc.source.slice(1, -1);
}

/**
 * The computed key of a dynamic argument like `:[name]`, at the offset of its `[`, and what closes it: nothing, or the
 * `]` that is missing while the argument is typed.
 */
export function getDynamicArgKey(arg: CompilerDOM.SimpleExpressionNode): [code: string, closer: string] {
	const { source } = arg.loc;
	return source.endsWith(']') ? [source, ''] : [source.slice(0, -1), ']'];
}

/** The attribute or the binding that names the slot of a slot outlet. */
export function getSlotNameProp(node: CompilerDOM.ElementNode) {
	return node.props.find(prop =>
		prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
			? prop.name === 'name'
			: prop.name === 'bind'
				&& prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& prop.arg.content === 'name'
	);
}

/** Whether the tag is that of the dynamic component, which renders what its `is` names (`isComponentTag` of Vue). */
export function isComponentTag(tag: string) {
	return tag === 'component' || tag === 'Component';
}

/** The `:is` binding of a `<component>` element, which renders the component its expression evaluates to. */
export function getComponentIsBinding(node: CompilerDOM.ElementNode) {
	if (!isComponentTag(node.tag)) {
		return;
	}
	for (const prop of node.props) {
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'bind'
			&& prop.arg?.loc.source === 'is'
			&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
		) {
			return { prop, arg: prop.arg, exp: prop.exp };
		}
	}
}

/** The static `is` attribute of a `<component>`, with a value. */
export function getComponentIsAttribute(node: CompilerDOM.ElementNode) {
	if (!isComponentTag(node.tag)) {
		return;
	}
	for (const prop of node.props) {
		if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE && prop.name === 'is' && prop.value) {
			return prop as CompilerDOM.AttributeNode & { value: CompilerDOM.TextNode };
		}
	}
}

/** The name of the static `ref` attribute of an element and the offset of the name in the template. */
export function getTemplateRef(node: CompilerDOM.ElementNode) {
	for (const prop of node.props) {
		if (
			prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
			&& prop.name === 'ref'
			&& prop.value
		) {
			return normalizeAttributeValue(prop.value);
		}
	}
}

/**
 * The prop that an argument-less `v-model` binds, or `undefined` for none, in which case its expression is
 * only checked on its own.
 */
export function getModelPropName(
	node: CompilerDOM.ElementNode,
	vueCompilerOptions: VueCompilerOptions,
): string | undefined {
	const tag = hyphenate(node.tag);
	const isElement = node.tagType === CompilerDOM.ElementTypes.ELEMENT;
	if (
		Object.hasOwn(vueCompilerOptions.vModelPropName, tag)
		// an entry of a native tag does not apply to a component of the same name, e.g. `<Input>`
		&& (isElement || node.tagType === CompilerDOM.ElementTypes.COMPONENT && !isNativeTag(tag))
	) {
		return vueCompilerOptions.vModelPropName[tag] || undefined;
	}
	if (isElement) {
		return getNativeModelPropName(node);
	}
	return 'modelValue';
}

// Follows the runtime directive that `transformModel` of `@vue/compiler-dom` picks:
// https://github.com/vuejs/core/blob/v3.5.40/packages/compiler-dom/src/transforms/vModel.ts#L48-L100
// `vModelText` writes `el.value`; the value of `vModelCheckbox` may be an array, a `Set` or a
// `true-value`, `vModelRadio` compares with `:value`, and `vModelDynamic` picks one of them at runtime,
// so those bind no prop.
function getNativeModelPropName(node: CompilerDOM.ElementNode): string | undefined {
	switch (node.tag) {
		case 'textarea':
		case 'select':
			return 'value';
		case 'input': {
			const type = CompilerDOM.findProp(node, 'type');
			if (type) {
				if (type.type === CompilerDOM.NodeTypes.DIRECTIVE) {
					return;
				}
				switch (type.value?.content) {
					case 'radio':
					case 'checkbox':
					case 'file':
						return;
				}
				return 'value';
			}
			return CompilerDOM.hasDynamicKeyVBind(node) ? undefined : 'value';
		}
	}
	// `@vue/compiler-dom` rejects `v-model` on other elements
	return 'modelValue';
}

/** Whether `tag` is the name of an element of HTML, SVG or MathML. */
export function isNativeTag(tag: string) {
	return isHTMLTag(tag) || isSVGTag(tag) || isMathMLTag(tag);
}

/**
 * Whether the names of `dataAttributes` are attributes of `node`, which its type is not asked for. A component takes
 * them as props, which it may declare, and a slot outlet has no attributes: it passes all it is given to the slot.
 */
export function hasDataAttributes(node: CompilerDOM.ElementNode) {
	return node.tagType !== CompilerDOM.ElementTypes.COMPONENT && node.tagType !== CompilerDOM.ElementTypes.SLOT;
}
