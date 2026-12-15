<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineOptions({ inheritAttrs: false });
defineProps<{ own?: string }>();
</script>

<template>
	<div><a v-bind="$attrs">x</a><button v-bind="$attrs">y</button></div>
</template>
