<script setup lang="ts">
import { defineComponent } from 'vue';

const Child = defineComponent({ emits: { change: (value: { alpha: string; beta: number }) => !!value } });
</script>

<template>
	<p @click="$event."></p>
	<p @click="$event.pre"></p>
	<p @click="$event.target?."></p>
	<p @click="($event.target as HTMLAnchorElement)."></p>
	<Child @change="$event." />
	<Child @change="$event.al" />
	<p v-for="$event in ['']" @click="$event."></p>
	<p @click="() => $event."></p>
	<p @click="$event. "></p>
</template>
