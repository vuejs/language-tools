<script setup lang="ts">
import GenericSelfAlias from './generic-self-alias.vue';
</script>

<template>
	<!-- A generic component that imports itself through a path alias: TS7022 on its root tag (the component's type is
	part of its own call); beside an undeclared attribute nothing is checked. Right: no error in the component, the
	lines below as for a relative import. -->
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
