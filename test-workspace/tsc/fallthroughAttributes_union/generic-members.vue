<script setup lang="ts">
import List from './list.vue';
import Names from './names.vue';

defineProps<{ named?: boolean }>();
</script>

<template>
	<component :is="named ? Names : List" />
</template>
