<script setup>
const interactive = Math.PI > 3;
</script>

<template>
	<component :is="interactive ? 'button' : 'span'" :aria-label="'Open'" />
</template>
