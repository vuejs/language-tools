<script setup lang="ts">
import WIsFunctional from './w-is-functional.vue';
import WIsFunctionalSfc from './w-is-functional-sfc.vue';
function onText(_s: string) {}
</script>

<template>
	<!-- the props of a functional component in a union root keep their types (its call returns `any`) -->
	<!-- @vue-expect-error -->
	<WIsFunctional :size="'x'" />
	<!-- @vue-expect-error -->
	<WIsFunctional @pick="onText" />
	<!-- @vue-expect-error -->
	<WIsFunctionalSfc :size="'x'" />
	<!-- @vue-expect-error -->
	<WIsFunctionalSfc @pick="onText" />
</template>
