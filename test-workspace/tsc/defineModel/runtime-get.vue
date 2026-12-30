<script setup lang="ts">
import { exactType } from '../shared';
import Child from './runtime-get-child.vue';

let size = '' as string | undefined;
let length = '';
let custom = '' as string | undefined;
let item = { id: 1 };

exactType({} as InstanceType<typeof Child>['length'], {} as string);
exactType({} as InstanceType<typeof Child>['item'], {} as { id: number });
exactType({} as InstanceType<typeof Child>['size'], {} as string | undefined);
exactType({} as InstanceType<typeof Child>['label'], {} as string | undefined);
exactType({} as InstanceType<typeof Child>['day'], {} as Date | undefined);
</script>

<template>
	<Child v-model:size="size" v-model:length="length" v-model:custom="custom" v-model:item="item" />
	<!-- @vue-expect-error -->
	<Child :length="1" />
	<!-- @vue-expect-error -->
	<Child :size="1" />
</template>
