<script setup lang="ts">
import { List } from './list';
</script>

<template>
	<List :items="[1]" v-slot="{ item }">{{ item.toFixed() }}</List>
</template>
