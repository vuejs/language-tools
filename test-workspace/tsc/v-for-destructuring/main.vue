<script setup lang="ts">
import { ref } from 'vue';
const field = ref<'name'>('name');
const d = ref(1);
const items: { name: string; k: 'name'; opt?: { a: number; d: number } }[] = [];
const text = (value: string) => value;
const num = (value: number) => value;
</script>

<template>
	<!-- the alias goes before the variable of the script -->
	<div v-for="{ k: field, [field]: val } in items">{{ text(val) }}</div>
	<div v-for="{ [field]: val } in items">{{ text(val) }}</div>
	<div v-for="{ k, [k]: val } in items">{{ text(val) }}</div>
	<div v-for="{ opt = { a: 1, d } } in items">{{ num(opt.d) }}</div>
	<div v-for="({ opt = { a: d &amp;&amp; 1, d }, [field]: v }, i) in items">{{ num(opt.a) }}{{ num(i) }}{{ text(v) }}</div>
	<div v-for="{ [field]: val } in items">
		<!-- @vue-expect-error -->
		{{ num(val) }}
	</div>
	<!-- @vue-expect-error -->
	<div v-for="{ [missing]: val } in items">{{ val }}</div>
</template>
