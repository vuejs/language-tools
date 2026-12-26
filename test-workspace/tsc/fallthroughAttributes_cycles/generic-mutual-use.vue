<script setup lang="ts">
import GenericMutualA from './generic-mutual-a.vue';
</script>

<template>
	<!-- Two generic components that are each other's root: an undeclared attribute is looked up through both, and
	arrives at the `button` of the one or the `a` of the other. The lookup follows the link of neither twice: it went
	on until TypeScript stopped it (TS5115), and every value of every attribute beside it was accepted. -->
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
