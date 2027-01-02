import picomatch from 'picomatch';
import type { VueCompilerOptions } from '../types.js';

export function getDefaultCompilerOptions(
	target = 99,
	lib = 'vue',
	typesRoot?: string,
): VueCompilerOptions {
	const dataAttributes = ['data-*'];

	return {
		target,
		lib,
		typesRoot,
		format: 'sfc',
		globalTemplateContext: false,
		jsxSlots: false,
		strictCssModules: false,
		inferComponentDollarEl: false,
		inferComponentDollarRefs: false,
		inferTemplateDollarAttrs: false,
		inferTemplateDollarEl: false,
		inferTemplateDollarRefs: false,
		inferTemplateDollarSlots: false,
		vapor: false,
		resolveStyleClassNames: 'scoped',
		fallthroughComponentNames: [
			'Transition',
			'KeepAlive',
			'Teleport',
			'Suspense',
		],
		dataAttributes,
		isDataAttribute: picomatch(dataAttributes),
		optionsWrapper: [`(await import('${lib}')).defineComponent(`, `)`],
		macros: {
			defineProps: ['defineProps'],
			defineSlots: ['defineSlots'],
			defineEmits: ['defineEmits'],
			defineExpose: ['defineExpose'],
			defineModel: ['defineModel'],
			defineOptions: ['defineOptions'],
			withDefaults: ['withDefaults'],
		},
		composables: {
			useAttrs: ['useAttrs'],
			useCssModule: ['useCssModule'],
			useSlots: ['useSlots'],
			useTemplateRef: ['useTemplateRef', 'templateRef'],
		},
		plugins: [],
		vModelPropName: {},
	};
}
