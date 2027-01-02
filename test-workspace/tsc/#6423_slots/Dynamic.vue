<script setup vapor lang="ts">
const props = defineProps<{ slotName: string }>();
</script>

<template>
	<slot name="title" />
	<slot :name="props.slotName" />
</template>
