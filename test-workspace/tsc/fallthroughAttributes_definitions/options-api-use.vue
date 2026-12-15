<script setup lang="ts">
import OptionsApi from './options-api.vue';

function onMouse(_e: MouseEvent) {}
</script>

<template>
	<!-- Vue passes the attributes of an Options API component to its root too -->
	<OptionsApi foo="x" disabled @click="onMouse" @done="onMouse" />
</template>
