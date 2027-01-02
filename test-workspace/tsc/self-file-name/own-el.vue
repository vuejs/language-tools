<!-- @inferComponentDollarEl true -->

<script setup lang="ts">
defineOptions({ name: 'Other' });
const condition = Math.random() > 1;
</script>

<template>
	<OwnEl v-if="condition" />
	<a v-else href="x" />
</template>
