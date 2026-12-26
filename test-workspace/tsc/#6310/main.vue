<script setup lang="ts">
import Child from './Child.vue';

const dataCy = 'checkout';
</script>

<template>
	<Child data-cy="checkout" data-extra="ok" />
	<Child :data-cy="dataCy" />
	<Child :data-cy />
	<!-- @vue-expect-error -->
	<Child :data-cy="123" />
	<!-- @vue-expect-error -->
	<Child data-extra="ok" />
	<div :data-extra="dataCy" />
</template>
