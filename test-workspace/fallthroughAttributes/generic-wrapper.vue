<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
import GenericButton from './generic-button.vue';

defineProps<{ items: T[]; tone?: string }>();
</script>

<template>
	<GenericButton :items="items"><slot /></GenericButton>
</template>
