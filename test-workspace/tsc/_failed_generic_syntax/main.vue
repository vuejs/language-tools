<!-- A `generic` attribute that is being typed: its syntax error is reported once, at the attribute. -->
<script setup lang="ts" generic="T, U extends">
defineProps<{ item: T; other?: U }>();
</script>

<template>
	<div />
</template>
