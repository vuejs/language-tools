<script setup lang="ts" generic="T extends string | number">
defineProps<{ modelValue?: T; open?: boolean }>();
defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
	<div />
</template>
