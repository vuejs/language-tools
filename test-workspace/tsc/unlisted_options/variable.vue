<script lang="ts">
import { defineComponent } from 'vue';
import Child from './Child.vue';

const registered = { LocalChild: Child };

export default defineComponent({ components: registered });
</script>

<template>
	<LocalChild label="ok" />
	<!-- @vue-expect-error -->
	<LocalChild :label="1" />
	<!-- @vue-expect-error -->
	<Unregistered />
</template>
