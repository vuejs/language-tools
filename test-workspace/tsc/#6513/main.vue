<script setup lang="ts">
const interactive: boolean = Math.PI > 3;
</script>

<template>
	<component :is="interactive ? 'button' : 'span'" :aria-label="'Open'" />
</template>
