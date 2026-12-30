<script setup lang="ts">
import type { FunctionalComponent } from 'vue';
import Child from './child.vue';
import Generic from './generic.vue';

const Functional: FunctionalComponent<{ text: string; flag?: boolean }> = () => null;
</script>

<template>
	<!-- Vue passes the empty string, or `true` for a prop that takes a boolean -->
	<Child text kebab-case flag text-or-flag />
	<Generic :items="[1]" text flag />
	<Functional text flag />
	<component :is="Child" text flag />

	<!-- @vue-expect-error -->
	<Child size />
	<!-- @vue-expect-error -->
	<Child count />
	<!-- Vue passes `true` for `false | string` and the empty string for `string | false`, which are one type -->
	<!-- @vue-expect-error -->
	<Child text-or-false />
</template>
