<script setup>
const rows = [1];
const box = { size: 1 };
let count = 1;
</script>

<template>
	<p :title="box.size" @click="count++">{{ rows.map(row => row) }} {{ rows }}</p>
</template>
