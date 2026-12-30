<script lang="ts">
import { defineComponent, type Directive } from 'vue';
import Tree from './setup.vue';

export default defineComponent({
	'components': { Foo: Tree },
	'directives': { bar: {} as Directive<any, number> },
});
</script>

<template>
	<Foo v-bar="1" :depth="1" />
	<!-- @vue-expect-error -->
	<Foo depth="1" />
	<!-- @vue-expect-error -->
	<Foo v-bar="'1'" :depth="1" />
</template>
