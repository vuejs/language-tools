<script setup lang="ts">
import { exactType } from '../shared';
import Child from './runtime-destructure-child.vue';

let item = { id: 1 };
let title = '';
let size = '' as string | undefined;

exactType({} as InstanceType<typeof Child>['modelValue'], {} as { id: number });
exactType({} as InstanceType<typeof Child>['title'], {} as string);
</script>

<template>
	<Child v-model="item" v-model:title="title" v-model:size="size" />
	<!-- @vue-expect-error -->
	<Child :model-value="1" title="" />
	<!-- @vue-expect-error -->
	<Child :title="1" />
</template>
