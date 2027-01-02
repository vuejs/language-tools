<script setup lang="ts">
import { defineComponent, h, ref, TransitionGroup, type FunctionalComponent } from 'vue';
import { exactType } from '../shared';

declare const Icon: FunctionalComponent<{ size?: number }>;

const Arrow = (props: { a: number }) => h('i', props.a);

const Comp = defineComponent({
	props: {
		size: Number,
	},
});

const icon = ref();

function setEl(el: unknown) {
	icon.value = el;
}
</script>

<template>
	<Icon v-for="n in 5" :key="n" :size="n" />
	<Arrow :a="1" :key="1" />
	<Icon key="a" />
	<Icon ref="icon" />
	<Icon :ref="setEl" />
	<TransitionGroup :key="1" ref="group">
		<div key="a"></div>
	</TransitionGroup>
	<component :is="Icon" :key="1" />

	<Comp :ref="el => exactType(el, {} as Element | import('vue').ComponentPublicInstance | null)" />

	<!-- @vue-expect-error a misspelt prop beside `key` is still reported -->
	<Icon :key="1" :siez="1" />
	<!-- @vue-expect-error a misspelt prop beside `ref` is still reported -->
	<Icon :ref="setEl" :siez="1" />
	<!-- @vue-expect-error a component that lists `key` has it checked -->
	<Comp :key="{}" />
</template>
