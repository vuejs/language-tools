<script setup lang="ts">
import Link from './link.vue';

defineProps<{ href?: string }>();
declare const anyValue: any;
const Functional = (_: { x: string }) => null;
</script>

<template>
	<component :is="href ? Link : 'span'" :to="href">label</component>
	<!-- the props of any member, whatever the kinds of the members -->
	<component :is="href ? Link : Functional" x="x" />
	<component :is="href ? Functional : 'span'" :x="href" />
	<!-- but the props of one member at least -->
	<!-- @vue-expect-error -->
	<component :is="href ? Link : Functional" />
	<!-- a component alone is still checked -->
	<!-- @vue-expect-error -->
	<Link :to="href" />
	<!-- a tag name alone is unchanged -->
	<component :is="'span'" class="x">label</component>
	<component :is="anyValue" :to="href">label</component>
</template>
