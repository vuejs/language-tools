<script setup lang="ts">
import RequiredRoot from './RequiredRoot.vue';
</script>

<template>
	<RequiredRoot :count="1" />
	<!-- @vue-expect-error the attributes are checked against the props of the root -->
	<RequiredRoot count="1" />
</template>
