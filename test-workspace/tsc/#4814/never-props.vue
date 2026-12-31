<script setup lang="ts">
defineProps<{ label?: string }>();
declare const Root: new() => { $props: { kind: 'link' } & { kind: 'action' } };
</script>

<template>
	<!-- @vue-expect-error -->
	<Root />
</template>
