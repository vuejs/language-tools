<script setup lang="ts">
defineSlots<Record<string, () => unknown>>();
</script>

<template>
	<slot name="header" />
	<math />
	<math></math>
</template>
