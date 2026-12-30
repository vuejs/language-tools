<script setup lang="ts">
import Call from './call.vue';
import ObjectOptions from './object.vue';
</script>

<template>
	<!-- foo is missing -->
	<ObjectOptions />
	<Call />
	<!-- foo is a string -->
	<ObjectOptions :foo="1" />
	<Call :foo="1" />
</template>
