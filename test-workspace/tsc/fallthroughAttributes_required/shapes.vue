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
	<!-- What the tag in each of these components misses is reported at that tag, in the component: nothing is reported
	a second time here, and the attributes that fall through are accepted. -->

	<!-- both roots require `bar`, and one of them `baz` -->
	<bothRequire />
	<bothRequire bar="x" />

	<!-- a root that may not render (`v-if` without `v-else`), and one of several possible components -->
	<vIfOnly />
	<isUnion />

	<!-- `v-bind="$attrs"` on the root sets nothing of its own; an object does, by the names of its type -->
	<attrsOnRoot />
	<attrsOnRoot bar="x" />
	<bindObject />

	<!-- a required prop with a default -->
	<overDefault />
	<overDefault id="b" />

	<!-- nothing receives the attributes (`inheritAttrs: false`, several roots) -->
	<inheritFalse />
	<multiRoot />

	<!-- `v-bind="$attrs"` on a component inside, which always renders or not -->
	<attrsInside />
	<attrsInside bar="x" />
	<attrsInsideVIf />

	<!-- a required `v-model` and a required listener of the root -->
	<modelRoot />
	<modelRoot model-value="x" />
	<listenerRoot />
	<listenerRoot @pick="() => {}" />

	<!-- a generic root, and a generic component between the root and the user -->
	<overGeneric />
	<overGeneric :items="[1]" />
	<overGenericWrapper />
	<overGenericWrapper bar="x" />

	<!-- a root that is no Vue file -->
	<overOpaque />
	<overOpaque bar="x" />

	<!-- a root in `<Transition>`, and the component itself as one of its roots -->
	<transitionRoot />
	<transitionRoot bar="x" />
	<selfOrBasic />
	<selfOrBasic bar="x" />
</template>
