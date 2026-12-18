<script setup lang="ts">
import GenericSelfRenamed from './generic-self-renamed.vue';
</script>

<template>
	<!-- A generic component that imports itself through a module, under a name that is nowhere its own: a known limit. Which
	roots may be the component itself is decided by their names, as asking the type of every root would change the
	declaration of nearly every component of a library. Right: the lines below. -->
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
