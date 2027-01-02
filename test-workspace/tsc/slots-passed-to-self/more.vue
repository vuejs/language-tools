<script setup lang="ts">
interface Item {
	label: string;
	children?: Item[];
}

defineProps<{ item: Item }>();
</script>

<template>
	<div>
		<slot :item="item" />
		<slot name="row" :data="{ id: 1 }" />
		<slot name="cell" :cell="1" />
		<More v-for="child in item.children" :item="child">
			<!-- these outlets give the slot something of their own besides what it is given -->
			<template #default="props"><slot v-bind="props" :parent="item" /></template>
			<template #row="{ data }"><slot name="row" v-bind="data" /></template>
			<!-- and this one gives it nothing else, by another name -->
			<template #cell="{ cell: value }"><slot name="cell" :cell="value" /></template>
		</More>
	</div>
</template>
