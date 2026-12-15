<script setup lang="ts">
import ModelChild from './modelChild.vue';
import WrapElement from './wrapElement.vue';
import WrapModelChild from './wrapModelChild.vue';
import WrapPropChild from './wrapPropChild.vue';

let text = '';
</script>

<template>
	<!-- a wrapper over an element: the prop and the listener reach the `<input>`, which takes neither -->
	<WrapElement v-model="text" />
	<!-- a wrapper over a component that declares the model: it takes both, and the listener has the type of the event,
	as on the component itself (`string | undefined` into a `string`) -->
	<WrapModelChild v-model="text" />
	<ModelChild v-model="text" />
	<!-- a wrapper over a component that declares the prop and not the event: Vue gives its `<div>` root the attributes
	without the update listener of a declared prop, so nothing takes it -->
	<WrapPropChild v-model="text" />
</template>
