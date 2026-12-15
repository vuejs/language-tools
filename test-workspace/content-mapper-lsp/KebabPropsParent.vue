<template>
	<KebabProps :ccc-ddd="'x'" />
	<KebabProps :cccDdd="'x'" />
	<KebabProps ccc-ddd="x" />
</template>

<script setup lang="ts">
import KebabProps from './KebabProps.vue';
</script>
