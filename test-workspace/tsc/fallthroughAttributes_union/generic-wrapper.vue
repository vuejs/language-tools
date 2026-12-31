<script setup lang="ts" generic="T">
import Generic from './generic.vue';

defineProps<{ items: T[] }>();
</script>

<template>
	<Generic :items :kind="1" :open="true" />
</template>
