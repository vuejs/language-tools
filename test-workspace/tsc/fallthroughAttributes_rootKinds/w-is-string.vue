<script setup lang="ts">
defineProps<{ as?: string }>();
</script>

<template>
	<component :is="as" />
</template>
