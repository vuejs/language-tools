<script lang="ts">
import { options } from './options';

export default { ...options };
</script>

<script setup lang="ts">
</script>

<template>
	<LocalChild label="ok" @save="id => id.toFixed()" />
	<local-child label="ok" />
	<!-- @vue-expect-error -->
	<LocalChild :label="1" />
	<!-- @vue-expect-error -->
	<LocalChild />
	<!-- @vue-expect-error -->
	<Unregistered />
	<input v-my-dir="'ok'" />
	<!-- @vue-expect-error -->
	<input v-my-dir="1" />
	<!-- @vue-expect-error -->
	<input v-unregistered />
</template>
