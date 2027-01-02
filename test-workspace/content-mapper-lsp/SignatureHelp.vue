<script setup lang="ts">
import SlotsChild from './SlotsChild.vue';
const size = 1;
const move = (by: number, unit?: string) => by;
</script>

<template>
	<p>{{ move(size) }} {{ size }}</p>
	<SlotsChild :fooBar="'a'" />
</template>
