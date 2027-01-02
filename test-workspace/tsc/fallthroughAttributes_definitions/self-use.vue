<script setup lang="ts">
import SelfByName from './self-by-name.vue';
import Self from './self.vue';
</script>

<template>
	<!-- a component that renders itself ends at its `<button>` -->
	<Self :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<Self :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<Self :depth="1" nope="x" />

	<!-- by the name of its file -->
	<SelfByName :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<SelfByName :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<SelfByName :depth="1" nope="x" />
</template>
