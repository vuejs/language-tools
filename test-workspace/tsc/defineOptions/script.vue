<!-- @strictTemplates true -->
<!-- @fallthroughAttributes true -->

<script lang="ts">
export default {
	name: 'Self' as const,
	inheritAttrs: false as const,
};
</script>

<template>
	<button><Self /></button>
</template>
