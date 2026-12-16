<script setup lang="ts">
import { exactType } from '../shared';
import Generic from './generic.vue';
import Js from './js.vue';
import Model from './model.vue';

exactType({} as InstanceType<typeof Model>['a'], {} as number);
exactType({} as InstanceType<typeof Model>['m'], {} as string);
exactType({} as InstanceType<typeof Js>['a'], {} as number);
// the slots that the template gives are the `$children` prop of `jsxSlots`
exactType(
	{} as NonNullable<InstanceType<typeof Model>['$props']['$children']>,
	{} as { header?: (props: { a: number }) => any },
);
</script>

<template>
	<Model :a="1" m="x" title="t" />
	<!-- @vue-expect-error -->
	<Model :a="'1'" m="x" />
	<!-- @vue-expect-error -->
	<Model :a="1" m="x" :title="1" />
	<Js :a="1" title="t" />
	<!-- @vue-expect-error -->
	<Js :a="'1'" />
	<Generic :item="1" :model-value="2" title="t" />
	<!-- @vue-expect-error -->
	<Generic :item="1" :model-value="'2'" />
</template>
