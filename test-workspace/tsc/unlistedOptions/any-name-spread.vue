<script lang="ts">
import { type Component, defineComponent } from 'vue';

const components: Record<string, Component> = {};

export default defineComponent({
	components: { ...components },
	props: { label: { type: String, required: true } },
});
</script>

<template>
	<Transition @enter="(_el, done) => done()" />
	<!-- @vue-expect-error -->
	<Transition name="a" :css="'a'" />
	<Registered :a="1" />
	<!-- the component itself, by the name of its file -->
	<AnyNameSpread label="ok" />
	<!-- @vue-expect-error -->
	<AnyNameSpread :label="1" />
</template>
