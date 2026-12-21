<script setup lang="ts" generic="T extends string">
import requires from './requires.vue';

defineProps<{ item: T }>();
</script>

<template>
	<requires :item />
</template>
