<script setup lang="ts">
import GenericSelfAlias from './generic-self-alias.vue';
</script>

<template>
	<!-- a generic component that imports itself through a path alias: the same answers as for a relative import -->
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
