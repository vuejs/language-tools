<script setup lang="ts">
defineProps<{ nested?: boolean }>();
</script>

<template>
	<!-- nothing gives the slot anything but itself -->
	<div><Only v-if="nested" v-slot="{ id }"><slot :id="id" /></Only></div>
</template>
