<script setup lang="ts">
import { Transition, TransitionGroup } from 'vue';

defineProps<{ group?: boolean }>();
</script>

<template>
	<component :is="group ? TransitionGroup : Transition">
		<slot />
	</component>
</template>
