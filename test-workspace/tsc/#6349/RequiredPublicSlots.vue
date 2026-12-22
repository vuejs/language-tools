<script setup lang="ts">
defineSlots<{ default(props: { value: string }): unknown; optional?(props: { count: number }): unknown }>();
</script>

<template>
	<slot :value="'test'" />
	<slot name="optional" :count="1" />
</template>
