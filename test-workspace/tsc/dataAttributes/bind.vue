<script setup lang="ts">
import { ref } from 'vue';

defineProps<{ id?: string }>();

const data = { 'data-state': 'open' };
const test = { 'test-id': 'a' };
const unknown = { value: 'a', label: 'Name' };
const dataAndUnknown = { 'data-state': 'open', value: 'a' };
const optional: { 'data-state'?: string } = {};
const union = data as typeof data | { id: string };
const unionOfUnknown = data as typeof data | { value: string };
const maybe = data as typeof data | undefined;
const reactive = ref(data);
const wrong = { 'data-state': 'open', id: {} };
</script>

<template>
	<span v-bind="data" />
	<span v-bind="test" />
	<span v-bind="dataAndUnknown" />
	<span v-bind="optional" />
	<span v-bind="union" />
	<span v-bind="maybe" />
	<span v-bind="reactive" />
	<span v-bind="{ 'data-state': 'open' }" />
	<span v-bind="{ 'data-state': 'open', onClick: e => e.clientX.toFixed() }" />
	<button v-bind="id ? { 'data-state': 'open', type: 'button' } : {}" />
	<button v-bind="{ ...data, type: 'button' }" />
	<span v-bind="data" v-bind.camel="unknown" />
	<math v-bind="unknown" />

	<!-- @vue-expect-error -->
	<span v-bind="unknown" />
	<!-- @vue-expect-error -->
	<span v-bind="{ value: 'a' }" />
	<!-- @vue-expect-error -->
	<span v-bind="unionOfUnknown" />
	<!-- @vue-expect-error -->
	<span v-bind="unknown" data-state="open" />
	<!-- @vue-expect-error -->
	<span v-bind="wrong" />
	<!-- @vue-expect-error -->
	<span v-bind="{ 'data-state': 'open', id: {} }" />
</template>
