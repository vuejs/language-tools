<script setup lang="ts" generic="T extends string">
import GenericMutualB from './generic-mutual-b.vue';

defineProps<{ a: T; x?: boolean }>();
</script>

<template>
	<GenericMutualB v-if="x" :b="a" />
	<button v-else />
</template>
