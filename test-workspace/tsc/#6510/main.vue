<script setup lang="ts">
const dataSlot = 'input';
const ariaLabel = 'Name';
</script>

<template>
	<!-- the same-name shorthand of a `data-*` attribute binds the camelized name, as that of any attribute -->
	<input :data-slot :aria-label />
</template>
