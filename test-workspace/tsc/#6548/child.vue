<script setup lang="ts">
defineSlots<{ default(props: { id: number }): unknown }>();
</script>

<template>
	<slot :id="1" />
</template>
