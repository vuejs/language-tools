<script setup lang="ts">
import WSvg from './w-svg.vue';
import WWSvg from './w-w-svg.vue';
import WSvgGeneric from './w-svg-generic.vue';
import WMathml from './w-mathml.vue';
import WCustomEl from './w-custom-el.vue';
import WOptions from './w-options.vue';
import WFunctional from './w-functional.vue';
import WPlain from './w-plain.vue';
import WUntyped from './w-untyped.vue';
import WLibrary from './w-library.vue';
import WRouterLink from './w-router-link.vue';
import WTransition from './w-transition.vue';
import WTransitionGroup from './w-transition-group.vue';
import WIsLiteral from './w-is-literal.vue';
import WIsString from './w-is-string.vue';
import WIsFunctional from './w-is-functional.vue';
import WIsLibrary from './w-is-library.vue';
import WIsComponent from './w-is-component.vue';
import WIsDefineComponent from './w-is-define-component.vue';
import WIsAny from './w-is-any.vue';
import WTwoFunctional from './w-two-functional.vue';
import WTwoLibrary from './w-two-library.vue';
import WTwoUntyped from './w-two-untyped.vue';
import WRegistered from './w-registered.vue';
import WVFor from './w-v-for.vue';
import WTemplateVIf from './w-template-v-if.vue';
import WComment from './w-comment.vue';
import GenericSfcRoot from './generic-sfc-root.vue';
import WGenericSfc from './w-generic-sfc.vue';
import WTwoGenericSfc from './w-two-generic-sfc.vue';

function onPick(_n: number) {}
function onText(_s: string) {}
function onMouse(_e: MouseEvent) {}
function onEl(_el: Element) {}
function onBool(_b: boolean) {}
</script>

<template>
	<!-- Every kind of root under a wrapper that declares nothing: a prop or attribute the root declares, of the right -->
	<!-- and of a wrong type, a name nobody declares, a listener the root declares (right and wrong handler), and one -->
	<!-- it does not. A wrong value is an error where the type of the root is known; an undeclared name only where every -->
	<!-- receiver is in view and closed. -->
	<!-- SVG element -->
	<WSvg :r="1" />
	<!-- @vue-expect-error -->
	<WSvg :r="{}" />
	<!-- @vue-expect-error -->
	<WSvg nope="x" />
	<WSvg @click="onMouse" />
	<!-- @vue-expect-error -->
	<WSvg @click="onText" />
	<!-- @vue-expect-error -->
	<WSvg @nope="onPick" />
	<!-- The attributes that Vue's SVG types declare with a hyphen, through one wrapper, two and a generic one -->
	<WSvg stroke-width="2" />
	<WSvg :stroke-width="2" />
	<!-- @vue-expect-error -->
	<WSvg :stroke-width="{}" />
	<!-- @vue-expect-error -->
	<WSvg foo-bar="x" />
	<WWSvg stroke-width="2" />
	<WWSvg :stroke-width="2" />
	<!-- @vue-expect-error -->
	<WWSvg :stroke-width="{}" />
	<!-- @vue-expect-error -->
	<WWSvg foo-bar="x" />
	<WSvgGeneric stroke-width="2" />
	<WSvgGeneric :stroke-width="2" />
	<!-- @vue-expect-error -->
	<WSvgGeneric :stroke-width="{}" />
	<!-- @vue-expect-error -->
	<WSvgGeneric foo-bar="x" />
	<!-- MathML element: Vue declares no MathML elements, any tag without a type takes anything -->
	<WMathml display="block" />
	<WMathml :display="{}" />
	<WMathml nope="x" />
	<WMathml @click="onMouse" />
	<WMathml @click="onText" />
	<WMathml @nope="onPick" />
	<!-- custom element, undeclared: the root names nothing (the same lookup as `<component>` without `is`) -->
	<WCustomEl title="x" />
	<WCustomEl :title="{}" />
	<WCustomEl nope="x" />
	<WCustomEl @click="onMouse" />
	<WCustomEl @click="onText" />
	<WCustomEl @nope="onPick" />
	<!-- Options API SFC (the same lookup as any imported SFC, and `defineAsyncComponent` of one) -->
	<WOptions :size="1" />
	<!-- @vue-expect-error -->
	<WOptions :size="'x'" />
	<!-- @vue-expect-error -->
	<WOptions nope="x" />
	<WOptions @pick="onPick" />
	<!-- @vue-expect-error -->
	<WOptions @pick="onText" />
	<!-- @vue-expect-error -->
	<WOptions @nope="onPick" />
	<!-- not a Vue file (defineComponent in .ts, functions, classes, libraries without the link, built-ins): its props, and anything besides -->
	<!-- FunctionalComponent<P, E> (the same lookup as `Transition` imported under another name) -->
	<WFunctional :size="1" />
	<!-- @vue-expect-error -->
	<WFunctional :size="'x'" />
	<WFunctional nope="x" />
	<WFunctional @pick="onPick" />
	<!-- @vue-expect-error -->
	<WFunctional @pick="onText" />
	<WFunctional @nope="onPick" />
	<!-- plain function -->
	<WPlain :size="1" />
	<!-- @vue-expect-error -->
	<WPlain :size="'x'" />
	<WPlain nope="x" />
	<WPlain @pick="onPick" />
	<!-- @vue-expect-error -->
	<WPlain @pick="onText" />
	<WPlain @nope="onPick" />
	<!-- any -->
	<WUntyped :size="1" />
	<WUntyped :size="'x'" />
	<WUntyped nope="x" />
	<WUntyped @pick="onPick" />
	<WUntyped @pick="onText" />
	<WUntyped @nope="onPick" />
	<!-- library .d.ts without the link (the same lookup as `defineComponent` in a .ts file, a class, a built-in imported under another name) -->
	<WLibrary :size="1" />
	<!-- @vue-expect-error -->
	<WLibrary :size="'x'" />
	<WLibrary nope="x" />
	<WLibrary @pick="onPick" />
	<!-- @vue-expect-error -->
	<WLibrary @pick="onText" />
	<WLibrary @nope="onPick" />
	<!-- RouterLink-shaped -->
	<WRouterLink :size="1" />
	<!-- @vue-expect-error -->
	<WRouterLink :size="'x'" />
	<WRouterLink nope="x" />
	<WRouterLink @nope="onPick" />
	<!-- Transition -->
	<WTransition name="x" />
	<!-- @vue-expect-error -->
	<WTransition :duration="'x'" />
	<WTransition nope="x" />
	<WTransition @before-enter="onEl" />
	<!-- @vue-expect-error -->
	<WTransition @before-enter="onText" />
	<WTransition @nope="onPick" />
	<!-- TransitionGroup (the same lookup as `KeepAlive`, `Teleport`, `Suspense` and a component in `GlobalComponents`) -->
	<WTransitionGroup tag="ul" />
	<!-- @vue-expect-error -->
	<WTransitionGroup :tag="1" />
	<WTransitionGroup nope="x" />
	<WTransitionGroup @before-enter="onEl" />
	<!-- @vue-expect-error -->
	<WTransitionGroup @before-enter="onText" />
	<WTransitionGroup @nope="onPick" />
	<!-- <component is> string literal -->
	<WIsLiteral type="submit" />
	<!-- @vue-expect-error -->
	<WIsLiteral :type="1" />
	<!-- @vue-expect-error -->
	<WIsLiteral nope="x" />
	<WIsLiteral @click="onMouse" />
	<!-- @vue-expect-error -->
	<WIsLiteral @click="onText" />
	<!-- @vue-expect-error -->
	<WIsLiteral @nope="onPick" />
	<!-- <component :is> string -->
	<WIsString title="x" />
	<WIsString nope="x" />
	<WIsString @click="onMouse" />
	<WIsString @click="onText" />
	<WIsString @nope="onPick" />
	<!-- <component :is> union with a function -->
	<WIsFunctional :size="1" />
	<WIsFunctional @pick="onPick" />
	<WIsFunctional nope="x" />
	<WIsFunctional @nope="onPick" />
	<!-- <component :is> union with a library component -->
	<WIsLibrary :size="1" />
	<!-- @vue-expect-error -->
	<WIsLibrary :size="'x'" />
	<WIsLibrary nope="x" />
	<WIsLibrary @pick="onPick" />
	<!-- @vue-expect-error -->
	<WIsLibrary @pick="onText" />
	<WIsLibrary @nope="onPick" />
	<!-- <component :is> Component -->
	<WIsComponent title="x" />
	<WIsComponent nope="x" />
	<WIsComponent @click="onMouse" />
	<WIsComponent @click="onText" />
	<WIsComponent @nope="onPick" />
	<!-- <component :is> DefineComponent -->
	<WIsDefineComponent title="x" />
	<WIsDefineComponent nope="x" />
	<WIsDefineComponent @click="onMouse" />
	<WIsDefineComponent @click="onText" />
	<WIsDefineComponent @nope="onPick" />
	<!-- <component :is> any -->
	<WIsAny title="x" />
	<WIsAny nope="x" />
	<WIsAny @click="onMouse" />
	<WIsAny @click="onText" />
	<WIsAny @nope="onPick" />
	<!-- two wrappers over a function -->
	<WTwoFunctional :size="1" />
	<!-- @vue-expect-error -->
	<WTwoFunctional :size="'x'" />
	<WTwoFunctional nope="x" />
	<WTwoFunctional @pick="onPick" />
	<!-- @vue-expect-error -->
	<WTwoFunctional @pick="onText" />
	<WTwoFunctional @nope="onPick" />
	<!-- two wrappers over a library component -->
	<WTwoLibrary :size="1" />
	<!-- @vue-expect-error -->
	<WTwoLibrary :size="'x'" />
	<WTwoLibrary nope="x" />
	<WTwoLibrary @pick="onPick" />
	<!-- @vue-expect-error -->
	<WTwoLibrary @pick="onText" />
	<WTwoLibrary @nope="onPick" />
	<!-- two wrappers over any -->
	<WTwoUntyped :size="1" />
	<WTwoUntyped :size="'x'" />
	<WTwoUntyped nope="x" />
	<WTwoUntyped @pick="onPick" />
	<WTwoUntyped @pick="onText" />
	<WTwoUntyped @nope="onPick" />
	<!-- registered through components: {} (the same lookup as `GlobalComponents` and `<ns.Comp>`) -->
	<WRegistered :size="1" />
	<!-- @vue-expect-error -->
	<WRegistered :size="'x'" />
	<!-- @vue-expect-error -->
	<WRegistered nope="x" />
	<WRegistered @pick="onPick" />
	<!-- @vue-expect-error -->
	<WRegistered @pick="onText" />
	<!-- @vue-expect-error -->
	<WRegistered @nope="onPick" />
	<!-- v-for root: a fragment, Vue passes the attributes to none of the elements -->
	<!-- @vue-expect-error -->
	<WVFor type="submit" />
	<!-- @vue-expect-error -->
	<WVFor :type="1" />
	<!-- @vue-expect-error -->
	<WVFor nope="x" />
	<!-- @vue-expect-error -->
	<WVFor @click="onMouse" />
	<!-- @vue-expect-error -->
	<WVFor @click="onText" />
	<!-- @vue-expect-error -->
	<WVFor @nope="onPick" />
	<!-- <template v-if> of one element: that element is the root -->
	<WTemplateVIf type="submit" />
	<!-- @vue-expect-error -->
	<WTemplateVIf :type="1" />
	<!-- @vue-expect-error -->
	<WTemplateVIf nope="x" />
	<WTemplateVIf @click="onMouse" />
	<!-- @vue-expect-error -->
	<WTemplateVIf @click="onText" />
	<!-- @vue-expect-error -->
	<WTemplateVIf @nope="onPick" />
	<!-- a comment beside the root: Vue skips it -->
	<WComment type="submit" />
	<!-- @vue-expect-error -->
	<WComment :type="1" />
	<!-- @vue-expect-error -->
	<WComment nope="x" />
	<WComment @click="onMouse" />
	<!-- @vue-expect-error -->
	<WComment @click="onText" />
	<!-- @vue-expect-error -->
	<WComment @nope="onPick" />
	<!-- a generic SFC (`T extends string | number`: `modelValue?: T`, `update:modelValue` of `T`, `open?: boolean`) -->
	<!-- written on it directly, for reference -->
	<GenericSfcRoot :model-value="'a'" @update:model-value="onText" />
	<!-- @vue-expect-error a listener alone infers nothing: `T` is its constraint -->
	<GenericSfcRoot @update:model-value="onText" />
	<!-- under one wrapper. The root's call in the wrapper infers `T` from what the wrapper writes, not from what its -->
	<!-- user writes, so a function typed by `T` is compared with its parameters in either direction: what the root -->
	<!-- accepts is accepted, a handler that fits in neither direction is an error, and one narrower than the -->
	<!-- constraint is accepted where the root itself rejects it (missed, never wrong) -->
	<WGenericSfc :model-value="'a'" />
	<WGenericSfc :model-value="'a'" @update:model-value="onText" />
	<!-- missed: the root itself rejects it -->
	<WGenericSfc @update:model-value="onText" />
	<!-- @vue-expect-error outside the constraint -->
	<WGenericSfc :model-value="true" />
	<!-- @vue-expect-error -->
	<WGenericSfc @update:model-value="onBool" />
	<!-- missed: the root itself rejects it (`T` is `'a'` there) -->
	<WGenericSfc :model-value="'a'" @update:model-value="onPick" />
	<WGenericSfc :open="true" />
	<!-- @vue-expect-error a prop not typed by the type parameter stays checked -->
	<WGenericSfc :open="1" />
	<!-- @vue-expect-error -->
	<WGenericSfc nope="x" />
	<WGenericSfc @update:model-value="v => v.toString()" />
	<!-- under two wrappers -->
	<WTwoGenericSfc :model-value="'a'" />
	<WTwoGenericSfc :model-value="'a'" @update:model-value="onText" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc :model-value="true" />
	<!-- missed: the root itself rejects it -->
	<WTwoGenericSfc :model-value="'a'" @update:model-value="onPick" />
	<WTwoGenericSfc :open="true" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc :open="1" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc nope="x" />
</template>
