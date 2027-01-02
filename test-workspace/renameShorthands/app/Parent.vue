<script setup lang="ts">
import { total } from '../lib/shared';
import Child from './Child.vue';
import { count } from './state';

const size = 1;
</script>

<template>
	<Child :count :size :total />
	{{ { count } }}
</template>
