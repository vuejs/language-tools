<script setup>
import Child from './child-js.vue';
</script>

<template>
	<Child v-slot="{ item }">{{ item.missing }}</Child>
</template>
