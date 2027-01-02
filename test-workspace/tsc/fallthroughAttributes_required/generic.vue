<script setup lang="ts" generic="T">
import basic from './basic.vue';

defineProps<{ item: T }>();
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<basic foo="x" />
</template>
