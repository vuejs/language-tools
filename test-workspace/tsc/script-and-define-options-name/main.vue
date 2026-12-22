<script lang="ts">
export default { name: 'FromScript' };
</script>

<script setup lang="ts">
defineOptions({ name: 'FromDefineOptions' });
defineProps<{ foo: string }>();
</script>

<template>
	<!-- @vue-expect-error `defineOptions` wins, as in the code that Vue compiles -->
	<FromDefineOptions />
</template>
