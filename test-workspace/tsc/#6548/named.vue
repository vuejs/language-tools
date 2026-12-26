<script setup lang="ts">
defineProps<{ nested?: boolean }>();
</script>

<template>
	<Named v-if="nested">
		<template #item="{ id, label }: { id: number; label: string }">
			<slot name="item" :id :label />
		</template>
	</Named>
	<slot v-else name="item" :id="1" label="a" />
</template>
