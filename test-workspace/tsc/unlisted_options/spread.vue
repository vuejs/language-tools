<script lang="ts">
import { defineComponent } from 'vue';
import { options } from './options';

export default defineComponent({ ...options });
</script>

<template>
	<LocalChild label="ok" />
	<!-- @vue-expect-error -->
	<LocalChild :label="1" />
	<!-- @vue-expect-error -->
	<Unregistered />
	<input v-focus="'ok'" />
	<!-- @vue-expect-error -->
	<input v-focus="1" />
	<!-- @vue-expect-error -->
	<input v-unregistered />
</template>
