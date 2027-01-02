<script setup lang="ts">
defineProps<{ on?: boolean }>();
</script>

<template>
	<template v-if="on"><button /></template>
	<button v-else />
</template>
