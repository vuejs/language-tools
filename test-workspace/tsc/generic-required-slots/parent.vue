<script setup lang="ts">
import { exactType } from '../shared';
import Comp from './comp.vue';
</script>

<template>
	<Comp :items="[1]">
		<template #row="{ item }">{{ exactType(item, {} as number) }}</template>
	</Comp>
	<Comp :items="[1]">
		<!-- @vue-expect-error a slot prop the slot does not have -->
		<template #row="{ other }">{{ other }}</template>
	</Comp>
</template>
