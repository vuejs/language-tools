<script setup lang="ts">
defineProps<{ msg: string }>();
</script>

<template>
	<div ref="el" :title="(msg as string)"><slot /></div>
</template>

<style scoped>
.a { color: red; }
</style>
