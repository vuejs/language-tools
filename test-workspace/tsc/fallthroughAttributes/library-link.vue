<script setup lang="ts">
defineOptions({ name: 'MyLink' });
defineProps<{ kind?: string }>();
</script>

<template>
	<!-- the component that is registered globally by the name of this file, and not this one -->
	<LibraryLink to="" />
</template>
