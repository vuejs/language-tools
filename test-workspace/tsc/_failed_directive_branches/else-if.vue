<script setup lang="ts">
import Child from "./child.vue";
const pick = Math.random();
void [Child, pick];
</script>

<template>
	<!-- @vue-expect-error -->
	<Child v-if="pick > 0.6" :n="'a'" />
	<!-- @vue-expect-error -->
	<Child v-else-if="pick > 0.3" :n="1" />
	<!-- @vue-expect-error -->
	<Child v-else :n="'a'" />
</template>
