<script setup lang="ts">
import Generic from './generic.vue';

declare const Library: new() => { $props: { kind: 1; open: boolean } | { kind: 2; [name: string]: unknown } };
declare const Texts: new() => { $props: { kind?: 1; [name: string]: string | number | undefined } };
</script>

<template>
	<!-- without `strictTemplates`, the props of a generic component take any name: that says nothing about a prop that only
		some members of a union declare -->
	<Generic :items="[1]" :kind="1" open />
	<Generic :items="[1]" :kind="2" text unknown />
	<Generic :items="['']" :kind="2" first />
	<!-- @vue-expect-error -->
	<Generic :items="[1]" :kind="2" size />

	<Library :kind="1" open />
	<Library :kind="2" other />
	<Texts text />
</template>
