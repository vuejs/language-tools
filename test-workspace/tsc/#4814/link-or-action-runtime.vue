<script setup lang="ts">
import Action from './action.vue';
import Link from './link.vue';

defineProps({ link: Boolean });
</script>

<template>
	<component :is="link ? Link : Action" />
</template>
