<script setup lang="ts">
import PlainRoot from './PlainRoot.vue';

declare const name: string;
declare const condition: boolean;

function onClick(event: MouseEvent) {
	return event;
}
</script>

<template>
	<div>
		<component :is="'button'" disabled aria-label="x" @click="onClick" />
		<svg><component :is="'path'" stroke-width="2" /></svg>
		<component :is="condition ? PlainRoot : 'a'" href="x" />
		<component :is="name" anything="x" />
		<component is="button" disabled />
		<!-- @vue-expect-error -->
		<component :is="'button'" :disabled="{}" />
		<!-- @vue-expect-error -->
		<component is="button" :disabled="{}" />
		<!-- @vue-expect-error -->
		<component :is="'button'" not-an-attribute />
		<!-- @vue-expect-error -->
		<component :is="condition ? PlainRoot : 'a'" :href="1" />
	</div>
</template>
