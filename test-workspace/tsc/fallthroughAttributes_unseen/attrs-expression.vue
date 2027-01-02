<script setup lang="ts">
defineOptions({ inheritAttrs: false });
</script>
<template><div><input v-bind="{ ...$attrs, type: 'text' }"></div></template>
