<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import type { Component } from 'vue';

type AsTag = 'a' | 'button' | 'div' | 'span' | (string & {});
const { as = 'div' } = defineProps<{ as?: AsTag | Component; size?: number }>();
</script>

<template>
	<component :is="as"><slot /></component>
</template>
