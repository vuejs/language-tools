<script setup lang="ts">
import Declared from './declared.vue';
import Index from './index.vue';
import LibraryLink from './library-link.vue';
import Root from './root.vue';
</script>

<template>
	<Root :depth="1" href="" />
	<!-- @vue-expect-error -->
	<Root :depth="1" :href="1" />
	<!-- @vue-expect-error -->
	<Root depth="1" />
	<Index :depth="1" href="" />
	<!-- @vue-expect-error -->
	<Index :depth="1" :href="1" />
	<!-- @vue-expect-error -->
	<Index depth="1" />
	<LibraryLink replace />
	<!-- @vue-expect-error -->
	<LibraryLink replace="1" />
	<Declared :depth="1" />
	<!-- @vue-expect-error -->
	<Declared depth="1" />
</template>
