<script setup lang="ts">
defineOptions({ inheritAttrs: false });
defineProps<{ size?: number }>();
defineEmits<{ pick: [n: number] }>();
</script>

<template>
	<div><button v-bind="$attrs" /></div>
</template>
