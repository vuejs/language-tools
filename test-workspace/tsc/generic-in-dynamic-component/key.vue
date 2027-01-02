<script setup lang="ts" generic="T">
defineProps<{ item?: T }>();
defineEmits<{
	pick: [item: T];
	close: [event: KeyboardEvent];
}>();
</script>

<template>
	<div />
</template>
