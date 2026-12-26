<script setup lang="ts" generic="T extends string">
defineProps<{ label: T; link?: boolean }>();
</script>

<template>
	<a v-if="link">{{ label }}</a>
	<button v-else>{{ label }}</button>
</template>
