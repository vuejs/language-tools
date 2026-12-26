<script setup lang="ts">
defineProps<{ mission: { crew: string[] } }>();
</script>

<template>
	<li v-for="item in ">{{ item }}</li>
	<li v-for="(item, i) of ">{{ item }}{{ i }}</li>
	<li v-for="{ length } in ">{{ length }}</li>
	<li v-for="item in"></li>
</template>
