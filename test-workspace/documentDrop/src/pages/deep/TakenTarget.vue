<script lang="ts">
import type { DropComponent } from './names';
import { DropItem } from './names';

export type Dropped = DropComponent | DropItem;
</script>

<script setup lang="ts">
const Button = 1;
</script>

<template>
	<div>{{ Button }}</div>
</template>
