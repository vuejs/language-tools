<script setup lang="ts" generic="T extends string | string[] = string[]">
defineProps<{ modelValue?: T }>();
defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
	<span>{{ modelValue }}</span>
</template>
