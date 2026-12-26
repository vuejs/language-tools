<script setup lang="ts">
import { exactType } from '../shared';
import Child from './child.vue';
import Named from './named.vue';
import Tree from './tree.vue';
</script>

<template>
	<Tree v-slot="props">{{ exactType(props, {} as { id: number }) }}</Tree>
	<Named>
		<template #item="props">{{ exactType(props, {} as { id: number; label: string }) }}</template>
	</Named>

	<!-- the parameters have the types that they are written with -->
	<Child v-slot="props: { id: number | string }">{{ exactType(props, {} as { id: number | string }) }}</Child>
	<Child v-slot="{ id }: { id: number | string }">{{ exactType(id, {} as number | string) }}</Child>

	<!-- and the slot is checked against them -->
	<!-- @vue-expect-error -->
	<Child v-slot="props: { id: string }">{{ exactType(props, {} as { id: string }) }}</Child>
	<!-- @vue-expect-error -->
	<Child v-slot="{ id }: { id: string }">{{ exactType(id, {} as string) }}</Child>
</template>
