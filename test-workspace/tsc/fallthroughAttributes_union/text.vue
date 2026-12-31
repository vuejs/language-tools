<script setup lang="ts">
defineProps<{ open?: string; 'aria-tone'?: string; hint?: string }>();
defineEmits<{ close: [text: string] }>();
</script>

<template>
	<p></p>
</template>
