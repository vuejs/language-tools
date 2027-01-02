<template>
	<Model v-model:fooBar="text" />
	<Model v-model:foo-bar="text" />
	<Model v-model="text" />
	<Model @update:foo-bar="() => {}" />
	<Model @update:fooBar="() => {}" />
</template>

<script setup lang="ts">
import Model from './Model.vue';
const text = 'x';
</script>
