<script setup lang="ts">
defineModel<string[]>({ default() { return []; } });
defineModel<string>('foo-bar', { default() { return 'x'; } });
const [destructured, mods] = defineModel('destructured', { type: Number, default() { return 1; } });
</script>

<template>
	{{ destructured }}{{ mods }}
</template>
