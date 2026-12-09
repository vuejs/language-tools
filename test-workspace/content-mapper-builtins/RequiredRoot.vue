<!-- @fallthroughAttributes true -->
<!-- @checkRequiredFallthroughAttributes true -->

<script setup lang="ts">
// the required `count` of the root falls through from the parent
import Child from './Child.vue';
</script>

<template>
	<Child />
</template>
