<script setup lang="ts">
import Child from './child.vue';

const item = 1;
</script>

<template>
	{{ item }}
	<Child v-slot="{ item }"><p>unused</p></Child>
	<Child v-slot="{ item }">{{ item }}</Child>
	<p v-for="item in 3"><Child><p>unused</p></Child></p>
</template>
