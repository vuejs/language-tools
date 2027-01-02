<script setup lang="ts" generic="T extends string">
defineProps<{ item?: T }>();
defineEmits<{ close: [event: KeyboardEvent] }>();
</script>

<template>
	<div />
</template>
