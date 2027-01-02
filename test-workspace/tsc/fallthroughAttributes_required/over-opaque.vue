<script setup lang="ts">
import opaque from './opaque';
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<opaque />
</template>
