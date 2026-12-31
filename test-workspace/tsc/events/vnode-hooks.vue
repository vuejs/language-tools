<!-- @strictTemplates true -->

<script setup lang="ts">
import { defineComponent, type FunctionalComponent, h, type VNode } from 'vue';
import { exactType } from '../shared';

const Comp = defineComponent({ props: { size: Number } });
const Functional: FunctionalComponent<{ size: number }> = props => h('i', props.size);
const tag = 'input' as const;

defineSlots<{ default(props: { size: number }): any }>();

function onMounted(vnode: VNode) {
	return vnode.el;
}
function onSize(size: number) {
	return size;
}
</script>

<template>
	<input @vue:mounted="({ el }) => el?.focus()" />
	<input @vue:mounted="exactType($event, {} as VNode)" />
	<input class="a" @vue:mounted="onMounted" @click="exactType($event, {} as PointerEvent)" />
	<div @vue:before-update="(vnode, oldVNode) => [exactType(vnode, {} as VNode), exactType(oldVNode, {} as VNode)]" />
	<div @vue:beforeUnmount="vnode => exactType(vnode, {} as VNode)" />
	<svg @vue:mounted="vnode => exactType(vnode, {} as VNode)" />

	<!-- as on a component -->
	<Comp @vue:mounted="vnode => exactType(vnode, {} as VNode)" />
	<Functional :size="1" @vue:mounted="vnode => exactType(vnode, {} as VNode)" />
	<component :is="tag" @vue:mounted="vnode => exactType(vnode, {} as VNode)" />

	<!-- @vue-expect-error -->
	<input @vue:mounted="onSize" />
	<!-- @vue-expect-error -->
	<input @vue:unknown="onMounted" />
	<!-- @vue-expect-error -->
	<Comp @vue:unknown="onMounted" />

	<!-- a slot has no hooks -->
	<!-- @vue-expect-error -->
	<slot :size="1" @vue:mounted="unknown" />
</template>
