<script setup lang="ts">
import basic from './basic.vue';
import other from './other.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<basic v-if="link" foo="x" />
	<!-- @vue-expect-error `bar` and `baz` are required, and the tag does not set them -->
	<other v-else foo="x" />
</template>
