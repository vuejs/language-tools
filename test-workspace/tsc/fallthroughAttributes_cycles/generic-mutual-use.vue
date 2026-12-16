<script setup lang="ts">
import GenericMutualA from './generic-mutual-a.vue';
</script>

<template>
	<!-- Two generic components that are each other's root: the lookup of an undeclared attribute comes round to where
	it started, TypeScript stops it (TS5115) and gives `any`, and every value of every attribute beside it is
	accepted, also of a declared prop. Right: the lines below. -->
	<GenericMutualA a="x" type="submit" />
	<GenericMutualA a="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericMutualA :a="1" />
	<!-- @vue-expect-error -->
	<GenericMutualA :a="1" type="submit" />
	<!-- @vue-expect-error -->
	<GenericMutualA a="x" :type="1" />
	<!-- @vue-expect-error -->
	<GenericMutualA a="x" nope="x" />
</template>
