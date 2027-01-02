<script setup lang="ts">
import type { FunctionalComponent } from 'vue';
import Child from './child.vue';
import Generic from './generic.vue';
import UnionChild from './union.vue';

const Functional: FunctionalComponent<{ text: string; flag?: boolean }> = () => null;

// a component of a library: nothing says what its attributes fall through to
type Union = { kind: 1; flag: boolean; kebabFlag?: boolean; textOrFlag?: string | boolean } | { kind: 2; text: string; count?: number };
declare const Library: new() => { $props: Union };
</script>

<template>
	<!-- Vue passes the empty string, or `true` for a prop that takes a boolean -->
	<Child text kebab-case flag text-or-flag />
	<Generic :items="[1]" text flag />
	<Functional text flag />
	<component :is="Child" text flag />

	<!-- also for a prop that only some members of a union have -->
	<Library :kind="1" flag kebab-flag text-or-flag />
	<Library :kind="2" text />
	<UnionChild :kind="1" flag />
	<!-- @vue-expect-error -->
	<Library :kind="2" text count />

	<!-- @vue-expect-error -->
	<Child size />
	<!-- @vue-expect-error -->
	<Child count />
	<!-- Vue passes `true` for `false | string` and the empty string for `string | false`, which are one type -->
	<!-- @vue-expect-error -->
	<Child text-or-false />
</template>
