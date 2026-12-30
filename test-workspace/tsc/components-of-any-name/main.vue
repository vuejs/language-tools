<script lang="ts">
import Child from './child.vue';

const components: Record<string, typeof Child> = { Child };

export default { components: { ...components } };
</script>

<template>
	<Child label="ok" />
	<!-- registered globally, without a type -->
	<GlobalLink to="/" v-slot="{ href }">{{ href }}</GlobalLink>
</template>
