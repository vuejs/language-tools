<script setup lang="ts">
import WIsFunctional from './w-is-functional.vue';
function onText(_s: string) {}
</script>

<template>
	<!-- the props of a functional component in a union root keep their types (missed: its call returns `any`) -->
	<!-- @vue-expect-error -->
	<WIsFunctional :size="'x'" />
	<!-- @vue-expect-error -->
	<WIsFunctional @pick="onText" />
</template>
