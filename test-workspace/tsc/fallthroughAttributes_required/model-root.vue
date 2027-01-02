<script setup lang="ts">
import modelChild from './model-child.vue';
</script>

<template>
	<!-- @vue-expect-error `modelValue` is required, and the tag does not set it -->
	<modelChild />
</template>
