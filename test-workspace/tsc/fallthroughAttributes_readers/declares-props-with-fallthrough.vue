<script setup lang="ts">
import type { ComponentPropsWithFallthrough } from 'vue-component-type-helpers';
import Button from './button.vue';

const props = defineProps<ComponentPropsWithFallthrough<typeof Button>>();
</script>

<template>
	<Button v-bind="props" />
</template>
