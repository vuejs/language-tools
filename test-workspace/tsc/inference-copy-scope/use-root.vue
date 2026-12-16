<script setup lang="ts">
import Root from './root.vue';
import Self from './self.vue';
</script>

<template>
	<Root />
	<Self :depth="0" />
	<!-- @vue-expect-error -->
	<Self :depth="'0'" />
</template>
