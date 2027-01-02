<script setup lang="ts">
import { total } from '../lib/shared';
import Child from '../app/Child.vue';

const size = 1;
</script>

<template>
	<Child :size :total />
</template>
