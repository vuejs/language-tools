<script setup lang="ts">
import chain from './chain.vue';
import declaresBar from './declares-bar.vue';
import elementRoot from './element-root.vue';
import generic from './generic.vue';
import isTags from './is-tags.vue';
import setsFoo from './sets-foo.vue';
import vIfRoots from './v-if-roots.vue';
</script>

<template>
	<!-- `sets-foo.vue` does not set `bar` on its root, which requires it: reported there, and not a second time here -->
	<setsFoo />
	<setsFoo bar="x" />
	<!-- @vue-expect-error -->
	<setsFoo :bar="1" />
	<setsFoo v-bind="{ bar: 'x' }" />
	<!-- @vue-expect-error -->
	<setsFoo nope="1" bar="x" />
	<!-- @vue-expect-error -->
	<setsFoo bar="x" :opt="'s'" foo="y" />

	<chain />
	<chain bar="x" />

	<declaresBar />
	<!-- @vue-expect-error -->
	<declaresBar bar="x" />

	<elementRoot />

	<generic :item="1" />
	<generic :item="1" bar="x" />

	<!-- one of the two roots is a `<button>` -->
	<vIfRoots />
	<vIfRoots bar="x" disabled />
	<!-- @vue-expect-error -->
	<vIfRoots bar="x" :opt="'s'" />
	<!-- @vue-expect-error -->
	<vIfRoots bar="x" nope="1" />

	<isTags />
	<!-- @vue-expect-error -->
	<isTags :disabled="'x'" />
	<!-- @vue-expect-error -->
	<isTags nope="x" />
</template>
