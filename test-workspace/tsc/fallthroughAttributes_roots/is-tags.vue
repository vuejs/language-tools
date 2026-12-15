<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ own?: string; link?: boolean }>();
</script>

<template>
	<component :is="link ? 'a' : 'button'">x</component>
</template>
