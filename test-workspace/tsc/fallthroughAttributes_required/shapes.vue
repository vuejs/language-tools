<script setup lang="ts">
import attrsInsideVIf from './attrs-inside-v-if.vue';
import attrsInside from './attrs-inside.vue';
import attrsOnRoot from './attrs-on-root.vue';
import bindObject from './bind-object.vue';
import bothRequire from './both-require.vue';
import inheritFalse from './inherit-false.vue';
import isUnion from './is-union.vue';
import listenerRoot from './listener-root.vue';
import modelRoot from './model-root.vue';
import multiRoot from './multi-root.vue';
import overDefault from './over-default.vue';
import overGenericWrapper from './over-generic-wrapper.vue';
import overGeneric from './over-generic.vue';
import overOpaque from './over-opaque.vue';
import selfOrBasic from './self-or-basic.vue';
import transitionRoot from './transition-root.vue';
import vIfOnly from './v-if-only.vue';
</script>

<template>
	<!-- every root requires `bar`; only one of them requires `baz`, which is not asked of the user -->
	<!-- @vue-expect-error -->
	<bothRequire />
	<bothRequire bar="x" />

	<!-- a root that may not render (`v-if` without `v-else`), and one of several possible components: nothing is asked -->
	<vIfOnly />
	<isUnion />

	<!-- `v-bind="$attrs"` on the root sets nothing of its own; an object does, by the names of its type -->
	<!-- @vue-expect-error -->
	<attrsOnRoot />
	<attrsOnRoot bar="x" />
	<bindObject />

	<!-- a required prop with a default is required all the same, as on a tag of that component -->
	<!-- @vue-expect-error -->
	<overDefault />
	<overDefault id="b" />

	<!-- nothing receives the attributes (`inheritAttrs: false`, several roots): nothing is asked -->
	<inheritFalse />
	<multiRoot />

	<!-- `v-bind="$attrs"` on a component inside: asked when that component always renders -->
	<!-- @vue-expect-error -->
	<attrsInside />
	<attrsInside bar="x" />
	<attrsInsideVIf />

	<!-- a required `v-model` and a required listener of the root -->
	<!-- @vue-expect-error -->
	<modelRoot />
	<modelRoot model-value="x" />
	<!-- @vue-expect-error -->
	<listenerRoot />
	<listenerRoot @pick="() => {}" />

	<!-- a generic root, and a generic component between the root and the user -->
	<!-- @vue-expect-error -->
	<overGeneric />
	<overGeneric :items="[1]" />
	<!-- @vue-expect-error -->
	<overGenericWrapper />
	<overGenericWrapper bar="x" />

	<!-- a root that is no Vue file -->
	<!-- @vue-expect-error -->
	<overOpaque />
	<overOpaque bar="x" />

	<!-- a root in `<Transition>`, and the component itself as one of its roots -->
	<!-- @vue-expect-error -->
	<transitionRoot />
	<transitionRoot bar="x" />
	<!-- @vue-expect-error -->
	<selfOrBasic />
	<selfOrBasic bar="x" />
</template>
