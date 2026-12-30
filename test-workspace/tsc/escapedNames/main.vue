<script setup lang="ts">
import { exactType } from '../shared';
import Child from './child.vue';

const text = '' as string | undefined;
</script>

<template>
	<Child :a'b="1" :c\d="1" @x'y="value => exactType(value, {} as number)">
		<template #s't="{ value }">{{ exactType(value, {} as number) }}</template>
	</Child>
	<!-- @vue-expect-error -->
	<Child :a'b="'1'" />
	<!-- @vue-expect-error -->
	<Child c\d="1" />
	<!-- @vue-expect-error -->
	<Child :unknown'prop="1" />
	<Child v-model:m\n.foo="text" />
	<!-- @vue-expect-error -->
	<Child v-model:m\n.unknown="text" />

	<!-- @vue-expect-error -->
	<div e'f />
	<!-- @vue-expect-error -->
	<div g\h />
	<!-- @vue-expect-error -->
	<p :title="text?.notExist" />
</template>
