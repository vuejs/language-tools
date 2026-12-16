<script setup lang="ts">
import { count } from './other';
const size = 2;
</script>

<template>
	<input :size />
	<p :count>{{ { count, size } }}</p>
</template>
