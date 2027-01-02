<script setup lang="ts">
import WIsComp from './lib/WIsComp.vue';
</script>

<template>
	<!-- @vue-expect-error -->
	<WIsComp :replace="'x'" />
</template>
