<script setup lang="ts">
import { ref } from 'vue';

const text = ref('');
const bool = ref(false);
</script>

<template>
	<!-- the attribute is valid HTML, which the `v-model` overwrites -->
	<input v-model="text" value="a">
	<input value="a" v-model="text">
	<input v-model="text" type="search" value="a">
	<textarea v-model="text" value="a" />
	<select v-model="text" value="a" />

	<!-- the binding is an error of Vue -->
	<!-- @vue-expect-error TS1117 -->
	<input v-model="text" :value="text">
	<!-- @vue-expect-error TS1117: Vue takes the first one -->
	<div title="a" :title="text" />

	<!-- the property is checked beside the attribute -->
	<!-- @vue-expect-error TS2322 -->
	<textarea value="a" v-model="bool" />
</template>
