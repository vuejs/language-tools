<script setup lang="ts">
const tag = 'input';
</script>

<template>
	<component :is="tag" />
	<!-- Vue's compiler takes `Component` for the dynamic component, as `component` -->
	<Component :is="tag" />
	<Component is="span" />
</template>
