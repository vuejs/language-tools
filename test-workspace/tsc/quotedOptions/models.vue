<script setup lang="ts">
import Child from './models-child.vue';
</script>

<template>
	<Child required="a" typed="b" :defaulted="2" :factory="{ id: 2 }" :method="{ id: 2 }" :computed="1" />
	<!-- @vue-expect-error -->
	<Child :computed="1" />
	<!-- @vue-expect-error -->
	<Child required="a" />
	<!-- @vue-expect-error -->
	<Child required="a" :computed="1" typed="c" />
	<!-- @vue-expect-error -->
	<Child required="a" :computed="1" defaulted="c" />
</template>
