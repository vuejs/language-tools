<script setup lang="ts">
import { exactType } from '../shared';
import Generic from './generic.vue';
import Js from './js.vue';
import Model from './model.vue';

// target 3.3 types the props of types through the runtime option, which the slots of `jsxSlots` join
exactType({} as InstanceType<typeof Model>['a'], {} as number);
exactType({} as InstanceType<typeof Model>['m'], {} as string);
exactType({} as InstanceType<typeof Js>['a'], {} as number);
</script>

<template>
	<Model :a="1" m="x" />
	<!-- @vue-expect-error -->
	<Model :a="'1'" m="x" />
	<Js :a="1" />
	<!-- @vue-expect-error -->
	<Js :a="'1'" />
	<Generic :item="1" :model-value="2" />
	<!-- @vue-expect-error -->
	<Generic :item="1" :model-value="'2'" />
</template>
