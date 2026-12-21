<script setup lang="ts" generic="T extends string | number, O extends object, R extends Ref<number | undefined>">
import { type Ref, toRefs } from 'vue';
import Child from './child.vue';
import { omit } from './util';

const props = defineProps<{ item?: T; object: O; label?: string; own?: string }>();
const { item, object } = props;
const rest = omit(props, 'own');
const refs = toRefs(props);
const constrainedToRef = {} as R;

const takesItem = (_item: T) => {};
const takesObject = (_object: O) => {};
const takesNumber = (_number: number) => {};
const takesString = (_string: string) => {};
</script>

<template>
	<Child v-if="rest.label" v-bind="rest" :label="takesString(rest.label)" />
	<Child v-if="refs.label" v-bind="refs" />
	<Child v-if="object" v-bind="object" />
	<template v-if="item">{{ takesItem(item) }}</template>
	<template v-if="object">{{ takesObject(object) }}</template>
	<template v-if="constrainedToRef">{{ takesNumber(constrainedToRef) }}</template>
	<!-- @vue-expect-error -->
	{{ takesItem(item) }}
	<!-- @vue-expect-error -->
	{{ rest.doesNotExist }}
</template>
