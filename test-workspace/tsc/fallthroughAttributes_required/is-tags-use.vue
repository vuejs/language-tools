<script setup lang="ts">
import isTags from './is-tags.vue';
</script>

<template>
	<!-- the root is an `<a>` or a `<button>`: an attribute one of them declares is accepted, as without the option -->
	<isTags href="/x" />
</template>
