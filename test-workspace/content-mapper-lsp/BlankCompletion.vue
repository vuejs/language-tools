<script setup lang="ts">
import SlotsChild from './SlotsChild.vue';
const count = 1;
function handle() {}
</script>

<template>
	<button @click="handle"></button>
	<p>{{ }}</p>
	<p>{{   }}</p>
	<p>{{
	}}</p>
	<p :title=" "></p>
	<p v-if=" "></p>
	<p>{{ count + }}</p>
	<p v-for="item in [count]" :key="item">{{ }}{{ item + }}</p>
	<p v-for="item in   ">{{ item }}</p>
	<SlotsChild v-slot="slotProps">{{ }}{{ slotProps }}</SlotsChild>
</template>
