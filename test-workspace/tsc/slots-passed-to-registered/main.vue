<script setup lang="ts">
import { exactType } from '../shared';
import Named from './named.vue';
import Panel from './registered-panel.vue';
</script>

<template>
	<Panel>
		<template #icon="props">{{ exactType(props.size, {} as number) }}</template>
	</Panel>
	<Named :depth="1">
		<template #icon="props">{{ exactType(props, {} as { depth: number }) }}</template>
	</Named>
</template>
