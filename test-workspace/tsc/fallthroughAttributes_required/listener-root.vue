<script setup lang="ts">
import listenerChild from './listener-child.vue';
</script>

<template>
	<!-- @vue-expect-error `onPick` is required, and the tag does not set it -->
	<listenerChild />
</template>
