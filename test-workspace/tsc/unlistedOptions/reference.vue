<script lang="ts">
import { defineComponent } from 'vue';
import { options } from './options';

export default defineComponent({ components: options.components });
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
</template>
