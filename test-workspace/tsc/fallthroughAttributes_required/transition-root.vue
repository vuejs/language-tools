<script setup lang="ts">
import basic from './basic.vue';
</script>

<template>
	<Transition>
		<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
		<basic foo="x" />
	</Transition>
</template>
