<script setup lang="ts" generic="T extends string">
import requires from './requires.vue';

const props = defineProps<{ item: T }>();
</script>

<template>
	<requires v-bind="props" />
</template>
