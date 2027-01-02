<script setup lang="ts">
const props = defineProps<{ checked?: string }>();
if (!props.checked) {
	throw new Error();
}
let assigned: string | null = 'a';
defineExpose({ checked: props.checked, assigned });
assigned = null;
</script>

<template><div /></template>
