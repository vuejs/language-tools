<script setup lang="ts">
// the root misses its required `count`, also where the parent passes it
import Child from './Child.vue';
</script>

<template>
	<!-- @vue-expect-error -->
	<Child />
</template>
