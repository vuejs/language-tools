<script setup lang="ts">
import basic from './basic.vue';

defineProps<{ bar?: number }>();
</script>

<template>
	<!-- @vue-expect-error `bar` is a prop of the component: it does not fall through, and is the component's to pass -->
	<basic foo="x" />
</template>
