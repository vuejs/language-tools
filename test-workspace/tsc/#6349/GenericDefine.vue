<script setup lang="ts" generic="T">
defineProps<{ item?: T }>();
defineSlots<{ title?(): unknown }>();
</script>

<template>
	<slot name="title" />
</template>
