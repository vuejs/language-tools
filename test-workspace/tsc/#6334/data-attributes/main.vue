<script setup lang="ts">
import Opted from '../Opted.vue';
import Setup from '../Setup.vue';
import DataProp from './DataProp.vue';

const id = 1;
</script>

<template>
	<!-- a `data-*` attribute is valid on any element, and falls through from any component -->
	<div data-x="1" :data-foo-bar="id"></div>
	<button data-a="1"></button>
	<svg data-x="1"></svg>
	<Opted label="a" data-x="1" :data-y="id" />
	<Setup label="a" data-x="1" />

	<!-- its value is still an expression that is checked -->
	<!-- @vue-expect-error -->
	<div :data-x="notDefined"></div>
	<!-- what a component declares is still checked beside it -->
	<!-- @vue-expect-error -->
	<Opted :label="1" data-x="1" />
	<!-- a declared prop of that name is checked as one (#1965) -->
	<DataProp data-count="1" />
	<!-- @vue-expect-error -->
	<DataProp :data-count="1" />
</template>
