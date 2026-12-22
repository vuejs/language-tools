<script setup lang="ts">
import basic from './basic.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<basic v-if="link" foo="x" />
	<button v-else />
</template>
