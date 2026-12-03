<script setup lang="ts">
import Declares from './Declares.vue';
import Optional from './Optional.vue';

const ariaLabel = 'ok';
</script>

<template>
	<Optional aria-label="close" />
	<Declares aria-label="ok" />
	<Declares :aria-label :aria-level="2" aria-hidden="true" />
	<!-- @vue-expect-error -->
	<Declares aria-label="ok" :aria-level="'wrong'" />
	<!-- @vue-expect-error -->
	<Declares :aria-level="2" />
	<!-- @vue-expect-error -->
	<Declares aria-label="ok" unknown-prop />
	<!-- @vue-expect-error -->
	<button aria-hidden="wrong" />
</template>
