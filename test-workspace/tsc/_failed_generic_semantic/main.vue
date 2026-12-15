<!-- An error in the `generic` attribute is reported once, at the attribute. -->
<script setup lang="ts" generic="T extends Missing, U extends 1 = 2">
defineProps<{ item: T; other?: U }>();
</script>

<template>
	<div />
</template>
