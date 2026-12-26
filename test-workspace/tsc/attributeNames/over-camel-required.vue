<script setup lang="ts">
import CamelRequired from './camel-required.vue';
</script>

<template>
	<!-- @vue-expect-error `ariaLabel` is required, and the tag does not set it -->
	<CamelRequired />
</template>
