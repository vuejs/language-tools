<script setup lang="ts">
import { exactType } from '../shared';
import Dynamic from './dynamic.vue';
import FileName from './file-name.vue';
import Generic from './generic.vue';
import More from './more.vue';
import Names from './names.vue';
import Options from './options.vue';
import Tree from './tree.vue';
</script>

<template>
	<Tree :item="{ label: '' }" v-slot="props">
		{{ exactType(props.depth, {} as number) }}
		{{ exactType(props.item.label, {} as string) }}
	</Tree>
	<Names :depth="1">
		<template #title="props">{{ exactType(props, {} as { depth: number }) }}</template>
		<template #row="props">{{ exactType(props, {} as { cells: string[] }) }}</template>
		<template #cell="props">{{ exactType(props, {} as { cell: string }) }}</template>
		<template #count="props">{{ exactType(props, {} as { count: number }) }}</template>
	</Names>
	<FileName :depth="1" v-slot="props">{{ exactType(props, {} as { depth: number }) }}</FileName>
	<Dynamic v-slot="props">{{ exactType(props.id, {} as number) }}</Dynamic>
	<Options :depth="1" v-slot="props">{{ exactType(props, {} as { depth: number }) }}</Options>
	<Generic :items="[1]" v-slot="props">{{ exactType(props, {} as { items: number[] }) }}</Generic>
	<More :item="{ label: '' }">
		<template #default="{ item, parent }">{{ item.label }}{{ parent?.label }}</template>
		<template #row="{ data, id }">{{ data?.id }}{{ id }}</template>
		<template #cell="props">{{ exactType(props, {} as { cell: number }) }}</template>
	</More>
</template>
