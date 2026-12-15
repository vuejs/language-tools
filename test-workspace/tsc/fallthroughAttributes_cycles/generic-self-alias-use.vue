<script setup lang="ts">
import GenericSelfAlias from './generic-self-alias.vue';
</script>

<template>
	<!-- A generic component that imports itself through a path alias: an undeclared attribute goes round the cycle,
	and a wrong value of it, or of a declared prop beside it, is accepted (the second and the third error below are
	missing). Right: the lines below as for a relative import. -->
	<GenericSelfAlias item="a" :depth="1" />
	<GenericSelfAlias item="a" :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelfAlias item="a" :depth="'x'" />
	<!-- @vue-expect-error -->
	<GenericSelfAlias item="a" :depth="'x'" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelfAlias item="a" :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<GenericSelfAlias item="a" :depth="1" nope="x" />
</template>
