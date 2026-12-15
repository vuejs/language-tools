<!-- @fallthroughAttributes true -->
<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({ props: { foo: String }, emits: ['done'] });
</script>

<template>
	<button />
</template>
