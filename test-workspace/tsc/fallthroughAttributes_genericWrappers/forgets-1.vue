<script setup lang="ts" generic="T extends string">
import requires from './requires.vue';

defineProps<{ item: T }>();
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<requires :item />
</template>
