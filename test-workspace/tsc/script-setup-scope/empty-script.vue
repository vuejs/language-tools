<template>
	{{ message.length }}
</template>

<script lang="ts">
</script>

<script setup>
// JavaScript, as Vue takes no language from the empty block
const message = /** @type {string} */ (JSON.parse('""'));
</script>
