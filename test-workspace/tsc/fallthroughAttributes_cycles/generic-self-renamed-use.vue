<script setup lang="ts">
import GenericSelfRenamed from './generic-self-renamed.vue';
</script>

<template>
	<!-- A generic component that imports itself through a module, under a name that is nowhere its own: no name tells
	that its root is the component itself. The lookup of an undeclared attribute knows it by the mark of the component,
	follows its link once, and arrives at the `button`. -->
	<GenericSelfRenamed item="a" :depth="1" />
	<GenericSelfRenamed item="a" :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelfRenamed item="a" :depth="'x'" />
	<!-- @vue-expect-error -->
	<GenericSelfRenamed item="a" :depth="'x'" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelfRenamed item="a" :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<GenericSelfRenamed item="a" :depth="1" nope="x" />
</template>
