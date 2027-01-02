<script setup lang="ts">
import { Functional } from './roots';
import SfcRoot from './sfc-root.vue';
defineProps<{ fn?: boolean }>();
</script>

<template>
	<component :is="fn ? Functional : SfcRoot" />
</template>
