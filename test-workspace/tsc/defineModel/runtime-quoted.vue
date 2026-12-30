<script setup lang="ts">
import Child from './runtime-quoted-child.vue';
</script>

<template>
	<Child size="small" />
	<!-- @vue-expect-error -->
	<Child :size="1" />
</template>
