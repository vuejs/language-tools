<!-- @fallthroughAttributes true -->
<script lang="ts">
export default { props: { foo: String } };
</script>

<script setup lang="ts">
import RuntimeProps from './runtime-props.vue';
</script>

<template>
	<RuntimeProps :count="1" />
</template>
