<script setup lang="ts">
// @ts-expect-error
import Unresolved from './not-exist.vue';

defineProps<{ label?: string }>();
</script>

<template>
	<Unresolved />
</template>
