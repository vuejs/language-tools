<script setup lang="ts">
import { type FunctionalComponent, h } from 'vue';

const Arrow = (props: { size?: number; options?: { spin?: boolean } }) => h('i', props.size);
const Icon: FunctionalComponent<{ size?: number }, { pick: [size: number] }> = props => h('i', props.size);
const Card = (props: { title: string }) => h('div', props.title);
const other = { other: 1 };
</script>

<template>
	<!-- nothing but what falls through to the root element -->
	<Arrow class="icon" />
	<Arrow :style="{ color: 'red' }" @click="() => {}" />
	<Arrow v-bind="{ id: 'icon' }" />
	<Icon class="icon" />
	<Icon @click="() => {}" />
	<component :is="Arrow" class="icon" />

	<!-- @vue-expect-error -->
	<Arrow class="icon" size="1" />
	<!-- @vue-expect-error -->
	<Arrow :options="other" />
	<!-- @vue-expect-error -->
	<Card class="card" />
</template>
