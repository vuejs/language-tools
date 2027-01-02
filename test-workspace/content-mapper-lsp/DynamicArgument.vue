<script setup lang="ts">
defineProps<{ mission: { crew: string } }>();
</script>

<template>
	<div :[mission.]="1"></div>
</template>
