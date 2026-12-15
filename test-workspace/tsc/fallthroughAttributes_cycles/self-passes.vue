<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ depth: number }>();
</script>

<template>
	<!-- what it writes on itself is looked up as for any user of it -->
	<SelfPasses v-if="depth > 1" :depth="depth - 1" type="submit" />
	<!-- @vue-expect-error -->
	<SelfPasses v-else-if="depth" :depth="depth - 1" :type="1" />
	<button v-else />
</template>
