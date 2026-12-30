<script lang="ts">
import { type Component, defineComponent } from 'vue';

const components: Record<string, Component> = {};

export default defineComponent({ components });
</script>

<template>
	<Transition @enter="(_el, done) => done()" />
	<!-- @vue-expect-error -->
	<Transition name="a" :css="'a'" />
	<!-- any component may be registered -->
	<Registered :a="1" />
</template>
