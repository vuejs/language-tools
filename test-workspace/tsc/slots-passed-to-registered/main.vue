<script setup lang="ts">
import { exactType } from '../shared';
import Panel from './registered-panel.vue';
</script>

<template>
	<Panel>
		<template #icon="props">{{ exactType(props.size, {} as number) }}</template>
	</Panel>
</template>
