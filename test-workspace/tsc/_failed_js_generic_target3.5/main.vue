<!-- JavaScript has no type parameters: an error of the attribute, and none of the generated code. -->
<script setup generic="T extends string">
defineProps({ foo: String });
</script>

<template>{{ foo }}</template>
