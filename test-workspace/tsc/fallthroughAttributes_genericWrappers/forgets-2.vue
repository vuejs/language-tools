<script setup lang="ts" generic="T extends string">
import inner from './forgets-1.vue';

defineProps<{ item: T }>();
</script>

<template>
	<inner :item />
</template>
