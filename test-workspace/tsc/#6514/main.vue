<script setup lang="ts">
import Comp from './comp.vue';

const CELL_ATTRIBUTE = 'data-cell';
const LABEL_ATTRIBUTE = 'aria-label';
</script>

<template>
	<button :[CELL_ATTRIBUTE]="'1'" />
	<button :[LABEL_ATTRIBUTE]="'Open'" />
	<button :data-cell="'1'" />
	<Comp :[CELL_ATTRIBUTE]="'1'" />
</template>
