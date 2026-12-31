<script setup lang="ts">
defineProps<{ kind?: string }>();
</script>

<template>
	<!-- the component that is registered globally by the name of this file, and not this one -->
	<RegisteredPanel>
		<template #icon="props"><slot name="icon" v-bind="props" /></template>
	</RegisteredPanel>
</template>
