<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { exactType } from '../shared';
import AnyNames from './any-names.vue';
import ArrayOptions from './array.vue';
import Expose from './expose.vue';
import Generic from './generic.vue';
import Js from './js.vue';
import Macros from './macros.vue';
import Model from './model.vue';
import NoEventsVapor from './no-events-vapor.vue';
import NoEvents from './no-events.vue';
import ObjectOptions from './object.vue';
import PropsOnly from './props-only.vue';
import RecursiveVariable from './recursive-variable.vue';
import Recursive from './recursive.vue';
import Spread from './spread.vue';
import Vapor from './vapor.vue';

const object = useTemplateRef<InstanceType<typeof ObjectOptions>>('object');
object.value?.withDefault.toFixed();

// Vue lets a component that declares no events emit any
declare const instances: {
	noEvents: InstanceType<typeof NoEvents>;
	noEventsVapor: InstanceType<typeof NoEventsVapor>;
	spread: InstanceType<typeof Spread>;
};
instances.noEvents.$emit('any-name', 1);
instances.noEventsVapor.emit('any-name', 1);
instances.spread.$emit('spreadEvent', 1);
// @ts-expect-error the events of the spread are declared
instances.spread.$emit('any-name');
</script>

<template>
	<!-- Vue spreads the options of `<script>` into the component -->
	<ObjectOptions ref="object" required="a" @kebab-event="id => exactType(id, {} as number)" @no-args="() => {}" />
	<!-- @vue-expect-error a required prop is missing -->
	<ObjectOptions />
	<!-- @vue-expect-error a string is no number -->
	<ObjectOptions required="a" with-default="a" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<ObjectOptions required="a" unknown="a" />

	<ArrayOptions :prop="1" @kebab-event="() => {}" @camel-event="() => {}" />

	<Spread spread="a" :mixed="1" @spread-event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error the prop of the mixin is missing -->
	<Spread spread="a" />

	<Expose required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Expose />

	<Generic required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Generic />

	<!-- a component that its own `components` option has -->
	<Recursive required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Recursive />
	<RecursiveVariable required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<RecursiveVariable />

	<Vapor required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Vapor />

	<Js required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Js />

	<!-- the props and the emits of the macros come after those options, and replace them -->
	<Macros of-setup="a" @of-setup="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error replaced -->
	<Macros of-setup="a" of-script="a" />
	<!-- @vue-expect-error replaced -->
	<Macros of-setup="a" @of-script="() => {}" />
	<Model model-value="a" />
	<!-- @vue-expect-error replaced -->
	<Model model-value="a" of-script="a" />
	<!-- each by itself -->
	<PropsOnly :of-setup="1" @of-script="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error replaced -->
	<PropsOnly :of-setup="1" of-script="a" />

	<!-- the events of a `string[]` have any name -->
	<AnyNames @any-name="() => {}" />
</template>
