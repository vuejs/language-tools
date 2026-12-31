<!-- @strictTemplates true -->

<script setup lang="ts">
import { h } from 'vue';

const Arrow = (props: { size?: number }) => h('i', props.size);
</script>

<template>
	<Arrow class="icon" />

	<!-- @vue-expect-error -->
	<Arrow class="icon" unknown="1" />
	<!-- @vue-expect-error -->
	<Arrow class="icon" @unknown="() => {}" />
</template>
