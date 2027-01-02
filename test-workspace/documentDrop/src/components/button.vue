<script lang="ts">
export type Size = 'small' | 'large';
</script>

<script setup lang="ts">
defineProps<{ size?: Size }>();
</script>

<template>
	<div>{{ size }}</div>
</template>
