<script setup lang="ts" generic="T extends string | number, O extends object, R extends Ref<number>">
import { type Ref, toRefs } from 'vue';
import Child from './child.vue';
import { omit } from './util';

const props = defineProps<{ item: T; object: O; own?: string }>();
const { item, object } = props;
const rest = omit(props, 'own');
const refs = toRefs(props);
const constrainedToRef = {} as R;

const takesItem = (_item: T) => {};
const takesObject = (_object: O) => {};
const takesNumber = (_number: number) => {};
</script>

<template>
	<Child v-bind="rest" />
	<Child v-bind="refs" />
	<Child v-bind="object" />
	{{ takesItem(item) }}
	{{ takesObject(object) }}
	{{ takesNumber(constrainedToRef) }}
	<!-- @vue-expect-error -->
	{{ takesNumber(item) }}
	<!-- @vue-expect-error -->
	<Child v-bind="item" />
</template>
