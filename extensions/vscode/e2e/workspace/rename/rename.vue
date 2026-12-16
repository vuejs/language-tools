<script setup lang="ts">
import { count } from './state';
const size = 2;
</script>

<template>
	<input :size />
	<p :count>{{ { count, size } }}</p>
</template>
