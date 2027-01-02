<script setup lang="ts" generic="T">
import WSvg from './w-svg.vue';

defineProps<{ items?: T[] }>();
</script>

<template>
	<WSvg />
</template>
