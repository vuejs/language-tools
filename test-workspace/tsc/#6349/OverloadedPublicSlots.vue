<script setup lang="ts">
defineSlots<{
	default(props: { kind: 'text'; text: string }): unknown;
	default(props: { kind: 'count'; count: number }): unknown;
	optional?: {
		(props: { kind: 'text'; text: string }): unknown;
		(props: { kind: 'count'; count: number }): unknown;
	};
	generic<T>(props: { item: T; list: T[] }): unknown;
}>();
</script>

<template>
	<div />
</template>
