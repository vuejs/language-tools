<script setup lang="ts" generic="T extends string">
import GenericMutualA from './generic-mutual-a.vue';

defineProps<{ b: T; x?: boolean }>();
</script>

<template>
	<GenericMutualA v-if="x" :a="b" />
	<a v-else />
</template>
