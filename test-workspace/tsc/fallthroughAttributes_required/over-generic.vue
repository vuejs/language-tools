<script setup lang="ts">
import genericChild from './generic-child.vue';
</script>

<template>
	<!-- @vue-expect-error `items` is required, and the tag does not set it -->
	<genericChild />
</template>
