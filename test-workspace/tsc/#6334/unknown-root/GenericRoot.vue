<script setup lang="ts" generic="T">
defineProps<{ modelValue?: T; open?: boolean }>();
defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
	<div />
</template>
