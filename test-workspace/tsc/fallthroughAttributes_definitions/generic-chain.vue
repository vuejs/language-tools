<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="U extends string | number">
import GenericTypedRoot from './generic-typed-root.vue';

defineProps<{ list: U[] }>();
</script>

<template>
	<GenericTypedRoot :items="list" />
</template>
