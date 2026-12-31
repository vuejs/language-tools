<script setup lang="ts">
import Child from './child.vue';
</script>

<template>
	<Child :item="1" />
	<!-- @vue-expect-error `item` is required -->
	<Child label="foo" />
</template>
