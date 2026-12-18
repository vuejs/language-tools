<script setup lang="ts">
defineProps<{ slotName: string }>();
</script>

<template>
	<slot name="title" />
	<component :is="$slots[slotName]" />
</template>
