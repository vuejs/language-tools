<!-- @fallthroughAttributes true -->
<script lang="ts">
import { defineComponent } from 'vue';
import BaseL from './BaseL.vue';
export default defineComponent({ components: { BaseL }, props: { label: String } });
</script>
<template><BaseL variant="a"><slot /></BaseL></template>
