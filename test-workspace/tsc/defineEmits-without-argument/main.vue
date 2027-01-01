<script setup lang="ts">
import Child from './child.vue';
</script>

<template>
	<Child title="" />
	<!-- @vue-expect-error `title` is required -->
	<Child />
	<!-- @vue-expect-error `title` is a string -->
	<Child :title="1" />
</template>
