<script setup lang="ts">
import KebabRequired from './kebab-required.vue';
</script>

<template>
	<!-- @vue-expect-error `aria-label` and `foo-bar` are required, and the tag does not set them -->
	<KebabRequired />
</template>
