<script setup lang="ts">
import GenericVIfRoots from './generic-v-if-roots.vue';
</script>

<template>
	<!-- Of the roots of a generic component one renders, as of any component: an attribute that only one of them
	declares is checked against that one. The component accepted every value of it. -->
	<GenericVIfRoots label="x" href="/x" />
	<GenericVIfRoots label="x" disabled />
	<GenericVIfRoots label="x" type="submit" />
	<!-- @vue-expect-error -->
	<GenericVIfRoots label="x" :href="1" />
	<!-- @vue-expect-error -->
	<GenericVIfRoots label="x" :disabled="1" />
	<!-- @vue-expect-error -->
	<GenericVIfRoots label="x" :type="1" />
	<!-- @vue-expect-error -->
	<GenericVIfRoots label="x" nope="x" />
</template>
