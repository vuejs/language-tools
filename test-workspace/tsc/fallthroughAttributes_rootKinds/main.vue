<script setup lang="ts">
import WSvg from './w-svg.vue';
import WMathml from './w-mathml.vue';
import WCustomEl from './w-custom-el.vue';
import WGlobalEl from './w-global-el.vue';
import WIntrinsicEl from './w-intrinsic-el.vue';
import WOptions from './w-options.vue';
import WAttrs from './w-attrs.vue';
import WObjectOptions from './w-object-options.vue';
import WObjectBare from './w-object-bare.vue';
import WSetupFunction from './w-setup-function.vue';
import WGenericSetupFunction from './w-generic-setup-function.vue';
import WFunctional from './w-functional.vue';
import WPlain from './w-plain.vue';
import WUntyped from './w-untyped.vue';
import WAsync from './w-async.vue';
import WClassStyle from './w-class-style.vue';
import WLibrary from './w-library.vue';
import WRouterLink from './w-router-link.vue';
import WTransition from './w-transition.vue';
import WTransitionRenamed from './w-transition-renamed.vue';
import WTransitionGroup from './w-transition-group.vue';
import WTransitionGroupRenamed from './w-transition-group-renamed.vue';
import WKeepAlive from './w-keep-alive.vue';
import WKeepAliveRenamed from './w-keep-alive-renamed.vue';
import WTeleport from './w-teleport.vue';
import WTeleportRenamed from './w-teleport-renamed.vue';
import WSuspense from './w-suspense.vue';
import WSuspenseRenamed from './w-suspense-renamed.vue';
import WIsLiteral from './w-is-literal.vue';
import WIsString from './w-is-string.vue';
import WIsFunctional from './w-is-functional.vue';
import WIsLibrary from './w-is-library.vue';
import WIsComponent from './w-is-component.vue';
import WIsDefineComponent from './w-is-define-component.vue';
import WIsAny from './w-is-any.vue';
import WIsNone from './w-is-none.vue';
import WTwoFunctional from './w-two-functional.vue';
import WTwoLibrary from './w-two-library.vue';
import WTwoUntyped from './w-two-untyped.vue';
import WGlobalSfc from './w-global-sfc.vue';
import WRegistered from './w-registered.vue';
import WNamespaced from './w-namespaced.vue';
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
function onVoid() {}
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
	<!-- MathML element: Vue declares no MathML elements, any tag without a type takes anything -->
	<WMathml display="block" />
	<WMathml :display="{}" />
	<WMathml nope="x" />
	<WMathml @click="onMouse" />
	<WMathml @click="onText" />
	<WMathml @nope="onPick" />
	<!-- custom element, undeclared: the root names nothing -->
	<WCustomEl title="x" />
	<WCustomEl :title="{}" />
	<WCustomEl nope="x" />
	<WCustomEl @click="onMouse" />
	<WCustomEl @click="onText" />
	<WCustomEl @nope="onPick" />
	<!-- custom element in GlobalComponents, a component without the link: its props, and anything besides -->
	<WGlobalEl :size="1" />
	<!-- @vue-expect-error -->
	<WGlobalEl :size="'x'" />
	<WGlobalEl nope="x" />
	<WGlobalEl @nope="onPick" />
	<!-- custom element in IntrinsicElementAttributes: looked up as a component, which names nothing -->
	<WIntrinsicEl :size="1" />
	<WIntrinsicEl :size="'x'" />
	<WIntrinsicEl nope="x" />
	<WIntrinsicEl @click="onMouse" />
	<WIntrinsicEl @click="onText" />
	<WIntrinsicEl @nope="onPick" />
	<!-- Options API SFC -->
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
	<!-- inheritAttrs: false + v-bind="$attrs" SFC -->
	<WAttrs type="submit" />
	<!-- @vue-expect-error -->
	<WAttrs :type="1" />
	<!-- @vue-expect-error -->
	<WAttrs nope="x" />
	<WAttrs @click="onMouse" />
	<!-- @vue-expect-error -->
	<WAttrs @click="onText" />
	<!-- @vue-expect-error -->
	<WAttrs @nope="onPick" />
	<!-- not a Vue file (defineComponent in .ts, functions, classes, libraries without the link, built-ins): its props, and anything besides -->
	<!-- defineComponent object with props / emits -->
	<WObjectOptions :size="1" />
	<!-- @vue-expect-error -->
	<WObjectOptions :size="'x'" />
	<WObjectOptions nope="x" />
	<WObjectOptions @pick="onPick" />
	<!-- @vue-expect-error -->
	<WObjectOptions @pick="onText" />
	<WObjectOptions @nope="onPick" />
	<!-- defineComponent object without -->
	<WObjectBare title="x" />
	<WObjectBare nope="x" />
	<WObjectBare @nope="onPick" />
	<!-- defineComponent function -->
	<WSetupFunction :size="1" />
	<!-- @vue-expect-error -->
	<WSetupFunction :size="'x'" />
	<WSetupFunction nope="x" />
	<WSetupFunction @pick="onPick" />
	<!-- @vue-expect-error -->
	<WSetupFunction @pick="onText" />
	<WSetupFunction @nope="onPick" />
	<!-- defineComponent generic function -->
	<WGenericSetupFunction :size="1" />
	<!-- @vue-expect-error -->
	<WGenericSetupFunction :size="{}" />
	<WGenericSetupFunction nope="x" />
	<WGenericSetupFunction @pick="onPick" />
	<!-- @vue-expect-error -->
	<WGenericSetupFunction @pick="onText" />
	<WGenericSetupFunction @nope="onPick" />
	<!-- FunctionalComponent<P, E> -->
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
	<!-- defineAsyncComponent: the component it loads, which gets the attributes as they are -->
	<WAsync :size="1" />
	<!-- @vue-expect-error -->
	<WAsync :size="'x'" />
	<!-- @vue-expect-error -->
	<WAsync nope="x" />
	<WAsync @pick="onPick" />
	<!-- @vue-expect-error -->
	<WAsync @pick="onText" />
	<!-- @vue-expect-error -->
	<WAsync @nope="onPick" />
	<!-- class-style -->
	<WClassStyle :size="1" />
	<!-- @vue-expect-error -->
	<WClassStyle :size="'x'" />
	<WClassStyle nope="x" />
	<WClassStyle @pick="onPick" />
	<!-- @vue-expect-error -->
	<WClassStyle @pick="onText" />
	<WClassStyle @nope="onPick" />
	<!-- library .d.ts without the link -->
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
	<!-- Transition renamed -->
	<WTransitionRenamed name="x" />
	<!-- @vue-expect-error -->
	<WTransitionRenamed :duration="'x'" />
	<WTransitionRenamed nope="x" />
	<WTransitionRenamed @before-enter="onEl" />
	<!-- @vue-expect-error -->
	<WTransitionRenamed @before-enter="onText" />
	<WTransitionRenamed @nope="onPick" />
	<!-- TransitionGroup -->
	<WTransitionGroup tag="ul" />
	<!-- @vue-expect-error -->
	<WTransitionGroup :tag="1" />
	<WTransitionGroup nope="x" />
	<WTransitionGroup @before-enter="onEl" />
	<!-- @vue-expect-error -->
	<WTransitionGroup @before-enter="onText" />
	<WTransitionGroup @nope="onPick" />
	<!-- TransitionGroup renamed -->
	<WTransitionGroupRenamed tag="ul" />
	<!-- @vue-expect-error -->
	<WTransitionGroupRenamed :tag="1" />
	<WTransitionGroupRenamed nope="x" />
	<WTransitionGroupRenamed @before-enter="onEl" />
	<!-- @vue-expect-error -->
	<WTransitionGroupRenamed @before-enter="onText" />
	<WTransitionGroupRenamed @nope="onPick" />
	<!-- KeepAlive -->
	<WKeepAlive :max="1" />
	<!-- @vue-expect-error -->
	<WKeepAlive :max="{}" />
	<WKeepAlive nope="x" />
	<WKeepAlive @nope="onPick" />
	<!-- KeepAlive renamed -->
	<WKeepAliveRenamed :max="1" />
	<!-- @vue-expect-error -->
	<WKeepAliveRenamed :max="{}" />
	<WKeepAliveRenamed nope="x" />
	<WKeepAliveRenamed @nope="onPick" />
	<!-- Teleport and Suspense: Vue warns and drops what they do not declare (not a root it passes to); accepted, a missing result -->
	<!-- Teleport -->
	<WTeleport disabled />
	<!-- @vue-expect-error -->
	<WTeleport :disabled="{}" />
	<WTeleport nope="x" />
	<WTeleport @nope="onPick" />
	<!-- Teleport renamed -->
	<WTeleportRenamed disabled />
	<!-- @vue-expect-error -->
	<WTeleportRenamed :disabled="{}" />
	<WTeleportRenamed nope="x" />
	<WTeleportRenamed @nope="onPick" />
	<!-- Suspense -->
	<WSuspense :timeout="1" />
	<!-- @vue-expect-error -->
	<WSuspense :timeout="{}" />
	<WSuspense nope="x" />
	<WSuspense @resolve="onVoid" />
	<!-- @vue-expect-error -->
	<WSuspense @resolve="onText" />
	<WSuspense @nope="onPick" />
	<!-- Suspense renamed -->
	<WSuspenseRenamed :timeout="1" />
	<!-- @vue-expect-error -->
	<WSuspenseRenamed :timeout="{}" />
	<WSuspenseRenamed nope="x" />
	<WSuspenseRenamed @resolve="onVoid" />
	<!-- @vue-expect-error -->
	<WSuspenseRenamed @resolve="onText" />
	<WSuspenseRenamed @nope="onPick" />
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
	<!-- <component> without is -->
	<WIsNone title="x" />
	<WIsNone nope="x" />
	<WIsNone @click="onMouse" />
	<WIsNone @click="onText" />
	<WIsNone @nope="onPick" />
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
	<!-- registered through GlobalComponents -->
	<WGlobalSfc :size="1" />
	<!-- @vue-expect-error -->
	<WGlobalSfc :size="'x'" />
	<!-- @vue-expect-error -->
	<WGlobalSfc nope="x" />
	<WGlobalSfc @pick="onPick" />
	<!-- @vue-expect-error -->
	<WGlobalSfc @pick="onText" />
	<!-- @vue-expect-error -->
	<WGlobalSfc @nope="onPick" />
	<!-- registered through components: {} -->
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
	<!-- namespaced <ns.Comp> -->
	<WNamespaced :size="1" />
	<!-- @vue-expect-error -->
	<WNamespaced :size="'x'" />
	<!-- @vue-expect-error -->
	<WNamespaced nope="x" />
	<WNamespaced @pick="onPick" />
	<!-- @vue-expect-error -->
	<WNamespaced @pick="onText" />
	<!-- @vue-expect-error -->
	<WNamespaced @nope="onPick" />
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
	<!-- written on it directly, for reference: the wrapper lines below give the same answers (the ones that do not are -->
	<!-- in generic-root-open.vue) -->
	<GenericSfcRoot :model-value="'a'" @update:model-value="onText" />
	<!-- @vue-expect-error a listener alone infers nothing: `T` is its constraint -->
	<GenericSfcRoot @update:model-value="onText" />
	<!-- under one wrapper -->
	<WGenericSfc :model-value="'a'" />
	<!-- @vue-expect-error as on the root itself -->
	<WGenericSfc @update:model-value="onText" />
	<!-- @vue-expect-error outside the constraint -->
	<WGenericSfc :model-value="true" />
	<!-- @vue-expect-error -->
	<WGenericSfc @update:model-value="onBool" />
	<!-- @vue-expect-error -->
	<WGenericSfc :model-value="'a'" @update:model-value="onPick" />
	<WGenericSfc :open="true" />
	<!-- @vue-expect-error a prop not typed by the type parameter stays checked -->
	<WGenericSfc :open="1" />
	<!-- @vue-expect-error -->
	<WGenericSfc nope="x" />
	<WGenericSfc @update:model-value="v => v.toString()" />
	<!-- under two wrappers -->
	<WTwoGenericSfc :model-value="'a'" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc :model-value="true" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc :model-value="'a'" @update:model-value="onPick" />
	<WTwoGenericSfc :open="true" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc :open="1" />
	<!-- @vue-expect-error -->
	<WTwoGenericSfc nope="x" />
</template>
