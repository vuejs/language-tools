<script setup lang="ts" generic="T extends string | string[] = string[]">
import { ref } from 'vue';
defineProps<{ modelValue?: T }>();
const selected = ref<T>();
defineExpose({ selected });
</script>

<template>
	<span />
</template>
