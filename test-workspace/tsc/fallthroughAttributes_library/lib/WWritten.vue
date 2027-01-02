<script setup lang="ts">
import WCased from './WCased.vue';
// a root that no import names, so that the declaration prints what the tag takes: names that are not declared by the
// component of the tag but by one below it, as they are written and in their other form
const Local = WCased;
defineProps<{ label2?: string }>();
</script>
<template><Local type="submit" :foo-bar="1" /></template>
