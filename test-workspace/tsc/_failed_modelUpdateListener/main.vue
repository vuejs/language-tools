<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Child from './child.vue';

let text = '';
</script>

<template>
	<!-- a component that declares its attributes and neither the update listener's prop nor its event -->
	<Child :model-value="text" :first-name="text" />
	<!-- reported on `v-model` -->
	<Child v-model="text" />
	<!-- reported on the argument -->
	<Child v-model:first-name="text" />
</template>
