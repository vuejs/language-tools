<script setup vapor lang="ts" generic="T">
defineProps<{ item?: T }>();
</script>

<template>
	<slot name="title" />
	<component :is="$slots.icon" />
</template>
