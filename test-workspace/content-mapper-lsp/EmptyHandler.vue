<script setup lang="ts">
import SlotsChild from './SlotsChild.vue';
import UnfinishedExpressionChild from './UnfinishedExpressionChild.vue';
const count = 1;
function handle() {}
</script>

<template>
	<button @click=""></button>
	<button @click="   "></button>
	<button @click="handle(); "></button>
	<button @click="/* c"></button>
	<button @click="// c"></button>
	<button v-on:click.stop=""></button>
	<UnfinishedExpressionChild @update:opts="" />
	<p v-for="item in [count]" :key="item">{{ item }}<button @click=""></button></p>
	<button @click="handle(); h"></button>
	<SlotsChild />
</template>
