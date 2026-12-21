<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 1 });
const model = defineModel<number>({ default: props => props.size });
defineEmits(['change']);
defineSlots<{ default(props: { size: number }): any }>();
</script>

<template><button @click="$emit('change')"><slot :size="$props.size + model" /></button></template>
