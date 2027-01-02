<script setup lang="ts">
import Tagged from './tagged.vue';
</script>

<template>
	<!-- @vue-expect-error -->
	<Tagged :cb="n => n.toFixed()" :req="1" />
</template>
