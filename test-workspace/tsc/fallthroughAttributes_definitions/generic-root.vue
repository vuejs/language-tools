<script setup lang="ts" generic="T extends string | number">
defineProps<{ modelValue?: T; defaultValue?: T; open?: boolean }>();
defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
	<div />
</template>
