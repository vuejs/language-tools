<script setup lang="ts">
defineProps<{ msg: string; count?: number }>();
defineEmits<{ ping: [n: number] }>();
defineModel<string>('val');
defineSlots<{ default(p: { x: number }): any; named(p: { y: string }): any }>();
defineExpose({ focus() {} });
</script>

<template vapor>
	<div></div>
</template>
