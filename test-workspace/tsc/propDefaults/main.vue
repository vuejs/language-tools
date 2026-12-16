<script setup lang="ts">
import { exactType } from '../shared';
import Destructure from './destructure.vue';
import DestructureRuntime from './destructure-runtime.vue';
import Js from './js.vue';
import Model from './model.vue';
import ModelMethod from './model-method.vue';
import ModelMethodJs from './model-method-js.vue';
import ModelMethodProps from './model-method-props.vue';
import ModelRuntimeProps from './model-runtime-props.vue';
import WithDefaults from './with-defaults.vue';

// the runtime applies a default, so the instance gives the prop without `undefined`
exactType({} as InstanceType<typeof WithDefaults>['a'], {} as number);
exactType({} as InstanceType<typeof WithDefaults>['b'], {} as number[]);
exactType({} as InstanceType<typeof WithDefaults>['d'], {} as number | undefined);
exactType({} as InstanceType<typeof Destructure>['a'], {} as number);
exactType({} as InstanceType<typeof Destructure>['foo-bar'], {} as string);
exactType({} as InstanceType<typeof Destructure>['c'], {} as number[]);
exactType({} as InstanceType<typeof Destructure>['d'], {} as number | undefined);
exactType({} as InstanceType<typeof DestructureRuntime>['a'], {} as number);
exactType({} as InstanceType<typeof DestructureRuntime>['d'], {} as number | undefined);
exactType({} as InstanceType<typeof Model>['modelValue'], {} as number);
exactType({} as InstanceType<typeof Model>['fooBar'], {} as string);
exactType({} as InstanceType<typeof Model>['o'], {} as number | undefined);
exactType({} as InstanceType<typeof ModelMethod>['modelValue'], {} as number);
exactType({} as InstanceType<typeof ModelMethod>['destructured'], {} as number);
exactType({} as InstanceType<typeof ModelMethod>['fn'], {} as () => void);
exactType({} as InstanceType<typeof ModelMethodJs>['modelValue'], {} as number);
exactType({} as InstanceType<typeof ModelMethodJs>['items'], {} as unknown[]);
exactType({} as InstanceType<typeof ModelMethodProps>['delayed'], {} as Promise<string>);
exactType({} as InstanceType<typeof ModelMethodProps>['bar'], {} as string);
exactType({} as InstanceType<typeof ModelRuntimeProps>['a'], {} as number | undefined);
exactType({} as InstanceType<typeof ModelRuntimeProps>['modelValue'], {} as number);
exactType({} as InstanceType<typeof ModelRuntimeProps>['o'], {} as number | undefined);
exactType({} as InstanceType<typeof Js>['a'], {} as number);
exactType({} as InstanceType<typeof Js>['d'], {} as number | undefined);
exactType({} as InstanceType<typeof Js>['modelValue'], {} as number);
</script>

<template>
	<!-- a default does not make a prop required for the parent -->
	<WithDefaults />
	<Destructure />
	<DestructureRuntime />
	<Model />
	<ModelMethod @update:model-value="value => exactType(value, {} as number)"
		@update:destructured="value => exactType(value, {} as number)"
		@update:fn="value => exactType(value, {} as () => void)" />
	<ModelMethodJs :inferred="[1, 2]" @update:model-value="value => exactType(value, {} as number)"
		@update:items="value => exactType(value, {} as unknown[])" />
	<ModelMethodProps foo="x" @update:delayed="value => exactType(value, {} as Promise<string>)"
		@update:bar="value => exactType(value, {} as string)" />
	<ModelRuntimeProps />
	<Js />
</template>
