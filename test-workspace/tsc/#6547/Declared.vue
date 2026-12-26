<script setup lang="ts">
defineSlots<{ default(props: { dataId: number }): unknown }>();
</script>

<template>
	<slot :data-id="42" data-undeclared="a" />
	<!-- @vue-expect-error -->
	<slot data-id="42" />
	<div :data-id="42" data-label="a" />
</template>
