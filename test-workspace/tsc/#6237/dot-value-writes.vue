<script setup lang="ts">
import { type ComputedRef, inject, type Ref } from 'vue';

const maybe = inject<Ref<number>>('maybe');
const readonlyMaybe = inject<ComputedRef<number>>('readonlyMaybe');
let plain: number | undefined = Math.random() > 0.5 ? 1 : undefined;
</script>

<template>
	<div v-if="maybe">{{ maybe.toFixed() }}</div>
	<button @click="() => { if (maybe !== undefined) maybe = 3; }" />
	<button @click="maybe = 3" />
	<!-- @vue-expect-error -->
	<button @click="maybe = 'x'" />

	<div v-if="readonlyMaybe">{{ readonlyMaybe.toFixed() }}</div>
	<!-- @vue-expect-error -->
	<button @click="() => { if (readonlyMaybe !== undefined) readonlyMaybe = 3; }" />
	<!-- @vue-expect-error -->
	<button @click="readonlyMaybe = 3" />

	<div v-if="plain">{{ plain.toFixed() }}</div>
	<button @click="() => { if (plain !== undefined) plain = undefined; }" />
	<button @click="plain = 2" />
	<!-- @vue-expect-error -->
	<button @click="plain = 'x'" />
</template>
