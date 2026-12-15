<script setup lang="ts">
import Self from './self.vue';
</script>

<template>
	<!-- a component that renders itself ends at its `<button>` -->
	<Self :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<Self :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<Self :depth="1" nope="x" />
</template>
