<script setup lang="ts">
import Child from "./child.vue";
const pick = Math.random();
void [Child, pick];
</script>

<template>
	<!-- @vue-ignore -->
	<Child v-if="pick > 0.5" :n="'a'" />
	<!-- @vue-expect-error -->
	<Child v-else :n="1" />
</template>
