<script setup lang="ts">
import { exactType } from '../shared';
import Child from './runtime-type-child.vue';

const date = new Date();

exactType({} as InstanceType<typeof Child>['date'], {} as Date | undefined);
exactType({} as InstanceType<typeof Child>['time'], {} as Date);
exactType({} as InstanceType<typeof Child>['id'], {} as string | number | undefined);
</script>

<template>
	<Child :date="date" :time="date" :id="1" />
	<!-- @vue-expect-error -->
	<Child :time="1" />
</template>
