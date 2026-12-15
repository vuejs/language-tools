<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineOptions({ inheritAttrs: false });
defineProps<{ own?: string }>();
</script>

<template>
	<div><button v-bind="$attrs">a</button></div>
</template>
