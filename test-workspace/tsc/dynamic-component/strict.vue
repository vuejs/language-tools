<!-- @strictTemplates true -->

<script setup lang="ts">
import { exactType } from '../shared';

let Foo!: new () => { $props: { foo: (_: string) => void; }; };
</script>

<template>
	<!-- a static `is` names what renders, as a binding of its value does, not a component named `component` -->
	<component is="span" />
	<component is="div">text</component>
	<!-- Vue takes `Component` for the dynamic component as it takes `component` -->
	<Component is="span" />
	<Component :is="Foo" :foo="e => exactType(e, {} as string)" />
	<!-- @vue-expect-error -->
	<Component :is="Foo" :foo="1" />
</template>
