<script setup lang="ts">
import Tagged from './tagged.vue';
</script>

<template>
	<!-- @vue-ignore -->
	<Tagged :cb="n => n.toFixed()" :req="1" />
</template>
