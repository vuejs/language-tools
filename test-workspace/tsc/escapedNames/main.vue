<script setup lang="ts">
import { exactType } from '../shared';
import Child from './child.vue';

const text = '' as string | undefined;
</script>

<template>
	<Child :t's="1" :a'b="1" :c\d="1" @x'y="value => exactType(value, {} as number)">
		<template #s't="{ value }">{{ exactType(value, {} as number) }}</template>
	</Child>
	<!-- @vue-expect-error -->
	<Child :t's="1" :a'b="'1'" />
	<!-- @vue-expect-error -->
	<Child :t's="1" c\d="1" />
	<!-- @vue-expect-error -->
	<Child :t's="1" :unknown'prop="1" />
	<Child :t's="1" v-model:m\n.foo="text" />
	<!-- @vue-expect-error -->
	<Child :t's="1" v-model:m\n.unknown="text" />

	<Child :t's="1" v-model:it's="text" :q'd="1" />
	<!-- @vue-expect-error -->
	<Child :t's="1" :it's="1" />
	<!-- @vue-expect-error -->
	<Child :t's="1" :q'd="'1'" />
	<!-- @vue-expect-error `t's` is required -->
	<Child />

	<!-- @vue-expect-error -->
	<div e'f />
	<!-- @vue-expect-error -->
	<div g\h />
	<!-- @vue-expect-error -->
	<p :title="text?.notExist" />
</template>
