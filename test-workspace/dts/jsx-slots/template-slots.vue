<script setup lang="ts">
defineProps<{
	rows: { id: number; label: string }[];
}>();
</script>

<template>
	<div>
		<slot name="header" :count="rows.length" />
		<slot v-for="row of rows" name="row" :row="row" />
	</div>
</template>
