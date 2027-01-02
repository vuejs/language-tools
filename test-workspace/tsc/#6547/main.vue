<script setup lang="ts">
import { exactType } from '../shared';
import Child from './Child.vue';
import Declared from './Declared.vue';
</script>

<template>
	<Child v-slot="{ dataId, dataLabel }">
		{{ exactType(dataId, {} as number) }}
		{{ exactType(dataLabel, {} as string) }}
	</Child>
	<Child>
		<template #dynamic="props">{{ exactType(props['data-id'], {} as number) }}</template>
	</Child>
	<Declared v-slot="{ dataId }">{{ exactType(dataId, {} as number) }}</Declared>
</template>
