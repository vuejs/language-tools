<script setup lang="ts">
import { AnyComponent } from './roots';
</script>

<template>
	<component :is="AnyComponent" />
</template>
