<script setup lang="ts">
import hasDefault from './has-default.vue';
</script>

<template>
	<!-- @vue-expect-error `id` is required, and the tag does not set it -->
	<hasDefault />
</template>
