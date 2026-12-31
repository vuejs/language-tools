<script>
import Child from './child.vue';

const components = { LocalChild: Child };

export default { components };
</script>

<template>
	<LocalChild label="ok" @save="id => id.toFixed()" />
	<!-- @vue-expect-error -->
	<LocalChild :label="1" />
</template>
