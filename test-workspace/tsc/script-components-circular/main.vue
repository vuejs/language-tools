<script setup lang="ts">
import DefineComponent from './define-component.vue';
import Generic from './generic.vue';
import JsExpose from './js-expose.vue';
import MutualA from './mutual-a.vue';
import MutualB from './mutual-b.vue';
import Options from './options.vue';
import Vapor from './vapor.vue';
</script>

<template>
	<!-- each is in the `components` option of its own `<script>`, or of that of a component there -->
	<Options required="a" @event="id => id.toFixed()" />
	<!-- @vue-expect-error a string is required -->
	<Options :required="1" />
	<!-- @vue-expect-error a string is required -->
	<DefineComponent :required="1" />
	<Generic :value="1" required="a" @event="value => value.toFixed()" />
	<!-- @vue-expect-error a string is required -->
	<Generic :value="1" :required="1" />
	<!-- @vue-expect-error a string is required -->
	<JsExpose :required="1" />
	<!-- @vue-expect-error a string is required -->
	<Vapor :required="1" />
	<!-- @vue-expect-error a string is required -->
	<MutualA :a="1" />
	<!-- @vue-expect-error a string is required -->
	<MutualB :b="1" />
</template>
