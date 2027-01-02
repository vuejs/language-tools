<script setup lang="ts">
import Camel from './camel.vue';

defineProps<{ plain?: boolean }>();
</script>

<template>
	<Camel v-if="!plain" />
	<button v-else />
</template>
