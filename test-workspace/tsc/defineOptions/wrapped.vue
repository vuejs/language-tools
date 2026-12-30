<!-- @strictTemplates true -->
<!-- @fallthroughAttributes true -->

<script setup lang="ts">
import type { ComponentOptions } from 'vue';

defineOptions(({
	name: 'Self' as const,
	inheritAttrs: (false as const),
} as const) satisfies ComponentOptions);
</script>

<template>
	<button><Self /></button>
</template>
