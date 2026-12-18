<script setup lang="ts">
import Child from './child.vue';
</script>

<template>
	<!-- a component that calls `useSlots()` takes any slot, and the slots of its template keep their props -->
	<Child v-slot="{ item }">{{ item.missing }}</Child>
</template>
