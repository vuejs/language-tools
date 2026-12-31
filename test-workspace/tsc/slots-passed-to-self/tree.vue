<script setup lang="ts">
import { exactType } from '../shared';

interface Item {
	label: string;
	children?: Item[];
}

defineProps<{ item: Item }>();
</script>

<template>
	<div>
		<slot :item="item" :depth="0" />
		<Tree v-for="child in item.children" :item="child">
			<template #default="props">
				{{ exactType(props, {} as { item: Item; depth: number }) }}
				<slot v-bind="props" />
			</template>
		</Tree>
	</div>
</template>
