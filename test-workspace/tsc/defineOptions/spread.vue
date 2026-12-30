<!-- @strictTemplates true -->
<!-- @fallthroughAttributes true -->

<script setup lang="ts">
import { key, shared } from './shared';

defineOptions({ name: 'Self', inheritAttrs: false, [key]: true, ...shared });
</script>

<template>
	<button><Self /></button>
</template>
