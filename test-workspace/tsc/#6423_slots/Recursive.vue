<script setup vapor lang="ts">
import Recursive from './Recursive.vue';
defineProps<{ depth: number }>();
</script>

<template>
	<slot name="title" :depth="depth" />
	<Recursive v-if="depth > 0" :depth="depth - 1">
		<template #title>
			<slot name="title" :depth="depth" />
		</template>
	</Recursive>
</template>
