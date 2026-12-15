<script setup lang="ts">
import MutualA from './mutual-a.vue';
import MutualC from './mutual-c.vue';
import SelfAlias from './self-alias.vue';
</script>

<template>
	<!-- An attribute nobody declares, which the lookup follows round a cycle that it cannot recognise (an import of the
	component itself through a path alias, two components that are each other's root): accepted, an error is right. -->
	<!-- @vue-expect-error -->
	<SelfAlias :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<SelfAlias :depth="1" nope="x" />
	<!-- @vue-expect-error -->
	<MutualA a="x" :type="1" />
	<!-- @vue-expect-error -->
	<MutualA a="x" :href="1" />
	<!-- @vue-expect-error -->
	<MutualA a="x" nope="x" />
	<!-- @vue-expect-error -->
	<MutualC c="x" :href="1" />
	<!-- @vue-expect-error -->
	<MutualC c="x" nope="x" />
</template>
