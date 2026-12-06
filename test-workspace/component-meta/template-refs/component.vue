<script setup lang="ts">
import { useTemplateRef } from 'vue';

const container = useTemplateRef('container');
// read once: v4 reports an unread binding of `<script setup>` (TS6133)
void container.value;
</script>

<template>
	<div ref="container">
		<slot></slot>
	</div>
</template>
