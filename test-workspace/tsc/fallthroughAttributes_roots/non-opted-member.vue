<script setup lang="ts">
import IsWithComponent from './is-with-component.vue';
</script>

<template>
	<!-- one member of the union root did not opt in and takes any attribute: the props it declares are still checked -->
	<!-- @vue-expect-error -->
	<IsWithComponent :replace="'x'" />
	<!-- @vue-expect-error -->
	<IsWithComponent :to="1" />
	<!-- @vue-expect-error -->
	<IsWithComponent class="c" :replace="'x'" />
</template>
