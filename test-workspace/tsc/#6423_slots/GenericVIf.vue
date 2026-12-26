<script setup vapor lang="ts" generic="T">
defineProps<{ item?: T }>();
</script>

<template>
	<div v-if="$slots.header"><slot name="header" /></div>
</template>
