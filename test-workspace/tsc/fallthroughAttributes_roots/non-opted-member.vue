<script setup lang="ts">
import IsWithComponent from './is-with-component.vue';
</script>

<template>
	<!-- the props that a member of the union root declares are checked -->
	<!-- @vue-expect-error -->
	<IsWithComponent :replace="'x'" />
	<!-- @vue-expect-error -->
	<IsWithComponent :to="1" />
	<!-- @vue-expect-error -->
	<IsWithComponent class="c" :replace="'x'" />
</template>
