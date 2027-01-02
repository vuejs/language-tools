<script setup lang="ts">
import Child from './child.vue';
</script>

<template>
	<Child foo="a" />
	<!-- foo is missing -->
	<Child />
</template>
