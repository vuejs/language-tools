<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({ props: { size: Number } });
</script>

<template><p>{{ size }}</p></template>
