<script setup>
import { defineComponent } from 'vue';

const Comp = defineComponent({ props: { size: Number }, emits: ['foo'] });
</script>

<template>
	<input @vue:mounted="vnode => vnode.el" />
	<Comp @vue:mounted="vnode => vnode.el" />
	<Comp @vue:before-update="(vnode, oldVNode) => [vnode.el, oldVNode.el]" @foo="() => {}" />
	<!-- @vue-expect-error -->
	<Comp @vue:mounted="vnode => vnode.unknown" />
</template>
