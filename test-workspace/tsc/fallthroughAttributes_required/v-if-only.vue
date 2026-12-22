<script setup lang="ts">
import basic from './basic.vue';

defineProps<{ show?: boolean }>();
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<basic v-if="show" foo="x" />
</template>
