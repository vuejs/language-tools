<script setup lang="ts">
import { exactType } from '../shared';
import Child from './runtime-get-child.vue';

let size = '';
let length = '';
let custom = '';

exactType({} as InstanceType<typeof Child>['length'], {} as string);
</script>

<template>
	<Child v-model:size="size" v-model:length="length" v-model:custom="custom" />
	<!-- @vue-expect-error -->
	<Child :length="1" />
</template>
