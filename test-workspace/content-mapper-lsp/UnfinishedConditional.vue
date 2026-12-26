<script setup lang="ts">
const cond = {} as boolean;
const other = 1;
</script>

<template>
	<p>{{ cond ? : other }}</p>
	<p>{{ cond ? }}</p>
	<p v-if="cond ? : other"></p>
	<p :title="cond ? "></p>
	<p :style="cond ? : {}"></p>
	<p v-for="item in cond ? : []">{{ item }}</p>
	<p @click="cond ? : other"></p>
	<p>{{ cond, }} {{ cond = }} {{ other }}</p>
</template>
