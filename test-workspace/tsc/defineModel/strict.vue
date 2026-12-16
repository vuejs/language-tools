<script setup lang="ts">
import { exactType } from '../shared';
import Comp from './comp.vue';
import Child from './default-method.vue';
import Generic from './default-method-generic.vue';

let foo!: number;
let bar!: number | undefined;
let list: string[] = [];
let count = 0;

exactType({} as InstanceType<typeof Child>['modelValue'], {} as string[]);
exactType({} as InstanceType<typeof Child>['fooBar'], {} as string);
</script>

<template>
	<!-- @vue-expect-error -->
	<Comp :bar="0" v-model:foo="foo" />
	<Comp v-if="bar" v-model:bar="bar" />
	<Child />
	<Child v-model="list" />
	<Child v-model:destructured="count" />
	<Child @update:model-value="value => exactType(value, {} as string[])"
		@update:foo-bar="value => exactType(value, {} as string)" />
	<Generic v-model="list" />
	<Generic :model-value="list" @update:model-value="value => exactType(value, {} as string[])" />
</template>
