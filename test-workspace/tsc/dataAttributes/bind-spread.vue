<script setup lang="ts" generic="Q extends { 'data-state'?: string }">
defineProps<{ q: Q; cond: boolean }>();

const identity = <T,>(value: T) => value;
</script>

<template>
	<!-- the object of a `v-bind` is checked as the same object spread into the attributes -->
	<span v-bind="q" />
	<button v-bind="cond ? { 'data-x': 1, onClick: e => e.clientX.toFixed() } : { onClick: e => e.clientX.toFixed() }" />
	<button v-bind="cond ? { 'data-x': 1, onClick: e => e.clientX.toFixed() } : {}" />
	<button v-bind="identity({ type: 'button' })" />

	<!-- @vue-expect-error -->
	<span v-bind="cond ? { 'data-x': 1 } : { foo: 1 }" />
	<!-- @vue-expect-error -->
	<span v-bind="cond ? { id: 'a' } : { foo: 1 }" />
</template>
