<script setup lang="ts">
defineProps<{ interactive: boolean }>();
</script>

<template>
	<component :is="interactive ? 'button' : 'span'" aria-label="Open" />
</template>
