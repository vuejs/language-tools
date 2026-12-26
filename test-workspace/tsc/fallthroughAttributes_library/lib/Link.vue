<script setup lang="ts">
interface LinkProps {
	to: string;
	replace?: boolean;
}
defineProps<LinkProps>();
</script>
<template><a><slot /></a></template>
