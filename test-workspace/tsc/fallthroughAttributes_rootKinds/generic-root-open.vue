<script setup lang="ts">
import WGenericSfc from './w-generic-sfc.vue';
import WTwoGenericSfc from './w-two-generic-sfc.vue';
function onText(_s: string) {}
</script>

<template>
	<!-- a value and a listener typed by the type parameter of a generic root, as on the root itself: `T` is inferred -->
	<!-- from the value there and the code works at run time (no error is right); through a wrapper the root's call in -->
	<!-- the wrapper has none of these values, `T` is its constraint and the listener is rejected -->
	<WGenericSfc :model-value="'a'" @update:model-value="onText" />
	<WTwoGenericSfc :model-value="'a'" @update:model-value="onText" />
</template>
