<script setup lang="ts">
import { type Size } from '@/components/button.vue';

defineProps<{ size: Size }>();
</script>

<template>
	<div>{{ size }}</div>
</template>
