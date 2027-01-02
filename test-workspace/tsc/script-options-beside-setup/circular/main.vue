<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { exactType } from '../../shared';
import Argument from './argument.vue';
import Component from './component.vue';
import Extends from './extends.vue';
import GenericArgument from './generic-argument.vue';
import GenericSpread from './generic-spread.vue';
import Js from './js.vue';
import OptionsFile from './options-file.vue';
import Emits from './emits.vue';
import OtherOptionsGeneric from './other-options-generic.vue';
import OtherOptionsSpread from './other-options-spread.vue';
import OtherOptions from './other-options.vue';
import Slots from './slots.vue';
import Spread from './spread.vue';
import Vapor from './vapor.vue';

const spread = useTemplateRef('spread');
spread.value?.$emit('event', 1);
// @ts-expect-error an unknown event
spread.value?.$emit('unknown');
exactType(spread.value!.$props.required, {} as string);
</script>

<template>
	<!-- the options of each have `components` that lead back to the component -->
	<Spread required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Spread />
	<!-- @vue-expect-error a number is no string -->
	<Spread :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<Spread required="a" unknown="a" />
	<Argument required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Argument />
	<!-- @vue-expect-error a number is no string -->
	<Argument :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<Argument required="a" unknown="a" />
	<Component required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Component />
	<!-- @vue-expect-error a number is no string -->
	<Component :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<Component required="a" unknown="a" />
	<Extends required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Extends />
	<!-- @vue-expect-error a number is no string -->
	<Extends :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<Extends required="a" unknown="a" />
	<OptionsFile required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<OptionsFile />
	<!-- @vue-expect-error a number is no string -->
	<OptionsFile :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<OptionsFile required="a" unknown="a" />
	<Slots required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Slots />
	<!-- @vue-expect-error a number is no string -->
	<Slots :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<Slots required="a" unknown="a" />
	<GenericSpread required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<GenericSpread />
	<!-- @vue-expect-error a number is no string -->
	<GenericSpread :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<GenericSpread required="a" unknown="a" />
	<GenericArgument required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<GenericArgument />
	<!-- @vue-expect-error a number is no string -->
	<GenericArgument :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<GenericArgument required="a" unknown="a" />
	<Js required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Js />
	<!-- @vue-expect-error a number is no string -->
	<Js :required="1" />
	<!-- @vue-expect-error neither a prop nor an event -->
	<Js required="a" unknown="a" />
	<Spread ref="spread" required="a" />
	<Slots v-slot="{ count }" required="a">{{ exactType(count, {} as number) }}</Slots>
	<Slots required="a">
		<!-- @vue-expect-error an unknown slot -->
		<template #unknown />
	</Slots>
	<Vapor v-slot="{ count }" required="a" @event="id => exactType(id, {} as number)">
		{{ exactType(count, {} as number) }}
	</Vapor>
	<!-- @vue-expect-error a required prop is missing -->
	<Vapor />
	<Vapor required="a">
		<!-- @vue-expect-error an unknown slot -->
		<template #unknown />
	</Vapor>

	<!-- other options of each have the type of the component -->
	<OtherOptions required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<OtherOptions />
	<OtherOptionsSpread required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<OtherOptionsSpread />
	<OtherOptionsGeneric required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<OtherOptionsGeneric />

	<!-- the events have the type of the component -->
	<Emits required="a" @event="id => exactType(id, {} as number)" />
	<!-- @vue-expect-error a required prop is missing -->
	<Emits />
</template>
