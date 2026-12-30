<script setup lang="ts">
defineProps<{ "a'b"?: number; 'c\\d'?: number }>();
defineEmits<{ "x'y": [value: number] }>();
defineSlots<{ "s't"(props: { value: number }): any }>();
defineModel<string, 'foo'>('m\\n');
</script>

<template>
	<slot name="s't" :value="1" />
	<!-- @vue-expect-error -->
	<slot name="s't" value="1" />
</template>
