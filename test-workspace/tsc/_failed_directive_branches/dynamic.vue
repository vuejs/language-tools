<script setup lang="ts">
import Child from "./child.vue";
const pick = Math.random();
void [Child, pick];
</script>

<template>
	<!-- @vue-expect-error -->
	<component :is="Child" v-if="pick > 0.5" :n="1" />
	<!-- @vue-expect-error -->
	<component :is="Child" v-else :n="'a'" />
</template>
