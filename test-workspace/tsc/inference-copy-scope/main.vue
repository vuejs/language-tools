<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { List } from './list';

const maybe = Math.random() > 0.5 ? [1] : undefined;
const rows = [[1], [2]];
const item = [1];
const objs = [{ items: [1] }];
const listRef = useTemplateRef('listRef');
listRef.value?.$props.items[0]?.toFixed();
</script>

<template>
	<!-- narrowed by the `v-if` of the tag -->
	<List v-if="maybe" :items="maybe" v-slot="{ item }">{{ item.toFixed() }}</List>
	<!-- narrowed by an outer `v-if` -->
	<template v-if="maybe">
		<List :items="maybe" v-slot="{ item }">{{ item.toFixed() }}</List>
	</template>
	<!-- a variable of `v-for` -->
	<template v-for="row in rows">
		<List :items="row" v-slot="{ item }">{{ item.toFixed() }}</List>
	</template>
	<!-- the props read the `item` of the script, not the parameter of the slot -->
	<List :items="item" v-slot="{ item }">{{ item.toFixed() }}</List>
	<!-- a `v-bind` object in `v-for` -->
	<template v-for="o in objs">
		<List v-bind="o" v-slot="{ item }">{{ item.toFixed() }}</List>
	</template>
	<!-- read through a template ref -->
	<List ref="listRef" :items="[1]" />
</template>
