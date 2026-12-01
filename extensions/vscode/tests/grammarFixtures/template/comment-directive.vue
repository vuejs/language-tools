<script setup lang="ts" generic="T">
defineProps<{ value: T }>();
</script>

<template>
	<!-- @vue-generic {string} -->
	<Comp value="a" />
	<!-- @vue-expect-error -->
	<Comp :value="1" />
</template>
