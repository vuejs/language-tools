<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import SameNameProp from './same-name-prop.vue';

defineProps<{ size?: number }>();
defineEmits<{ click: [n: number] }>();
</script>

<template>
	<SameNameProp />
</template>
