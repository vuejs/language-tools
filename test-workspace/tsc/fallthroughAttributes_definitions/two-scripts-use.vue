<script setup lang="ts">
import TwoScripts from './two-scripts.vue';
</script>

<template>
	<!-- the root declares its attributes, and neither it nor the component has this one -->
	<!-- @vue-expect-error -->
	<TwoScripts nope="x" />
</template>
