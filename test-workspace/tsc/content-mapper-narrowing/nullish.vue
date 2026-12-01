<script setup lang="ts">
import { exactType } from '../shared';

// wrapping keeps a type that an intersection with a ref collapses to `never`
const prNumber = undefined;
const maybe = undefined as string | undefined;
</script>

<template>
	<span v-if="prNumber">{{ prNumber }}</span>
	<span v-else>{{ exactType(prNumber, undefined) }}</span>
	<span v-if="maybe">{{ exactType(maybe, {} as string) }}</span>
</template>
