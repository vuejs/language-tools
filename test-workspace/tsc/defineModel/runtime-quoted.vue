<script setup lang="ts">
import { exactType } from '../shared';
import Child from './runtime-quoted-child.vue';

exactType({} as InstanceType<typeof Child>['size'], {} as string);
exactType({} as InstanceType<typeof Child>['count'], {} as number | undefined);
exactType({} as InstanceType<typeof Child>['step'], {} as number);
exactType({} as InstanceType<typeof Child>['total'], {} as number);
</script>

<template>
	<Child :start="0" size="small" />
	<!-- @vue-expect-error -->
	<Child :start="0" :size="1" />
	<!-- @vue-expect-error `size` is required -->
	<Child :start="0" />
	<!-- @vue-expect-error -->
	<Child :start="0" size="small" count="1" />
</template>
