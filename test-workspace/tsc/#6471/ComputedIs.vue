<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import { computed } from 'vue';

const { href } = defineProps<{ href?: string }>();
const root = computed(() => (href ? 'a' : 'button'));
</script>

<template>
	<component :is="root"><slot /></component>
</template>
