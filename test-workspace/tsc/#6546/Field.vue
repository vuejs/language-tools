<script setup lang="ts" generic="T">
defineProps<{ value: T }>()
</script>

<template>
	<input :value="value" />
</template>
