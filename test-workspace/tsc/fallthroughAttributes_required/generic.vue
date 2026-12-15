<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
import basic from './basic.vue';

defineProps<{ item: T }>();
</script>

<template>
	<basic foo="x" />
</template>
