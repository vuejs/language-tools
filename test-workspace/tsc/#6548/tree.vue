<script setup lang="ts">
defineProps<{ nested?: boolean }>();
</script>

<template>
	<Tree v-if="nested" v-slot="props: { id: number }">
		<slot v-bind="props" />
	</Tree>
	<slot v-else :id="1" />
</template>
