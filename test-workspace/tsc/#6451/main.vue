<script setup lang="ts">
import Link from './link.vue';

defineProps<{ href?: string }>();
declare const anyValue: any;
</script>

<template>
	<component :is="href ? Link : 'span'" :to="href">label</component>
	<!-- a component alone is still checked -->
	<!-- @vue-expect-error -->
	<Link :to="href" />
	<!-- a tag name alone is unchanged -->
	<component :is="'span'" class="x">label</component>
	<component :is="anyValue" :to="href">label</component>
</template>
