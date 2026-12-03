<script setup lang="ts">
import { count } from './constants';

function takeString(_callback: () => string) {}
</script>

<template>
	<div v-if="count" />
	{{ takeString(() => count) }}
	<span>{{ takeString(async () => count) }}</span>
</template>
