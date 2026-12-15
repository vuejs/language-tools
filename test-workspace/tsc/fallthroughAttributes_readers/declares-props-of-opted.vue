<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import type { ComponentProps } from 'vue-component-type-helpers';
import Button from './button.vue';

const props = defineProps<ComponentProps<typeof Button>>();
</script>

<template>
	<Button v-bind="props" />
</template>
