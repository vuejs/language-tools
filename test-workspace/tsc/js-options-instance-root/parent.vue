<script setup lang="ts">
import Main from './main.vue';
</script>

<template>
	<Main :flag="true" title="x" />
	<!-- @vue-expect-error `nope` falls through to the root of the root, a `div` -->
	<Main nope="1" />
</template>
