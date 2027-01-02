<!-- @inferComponentDollarRefs true -->

<script setup lang="ts">
defineOptions({ name: 'Other' });
const condition = Math.random() > 1;
</script>

<template>
	<div>
		<OwnRefs v-if="condition" ref="self" />
		<a ref="link" />
	</div>
</template>
