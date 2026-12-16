<!-- Vue reads the first of each block and fails the build on the others, which the editor reports -->
<script setup lang="ts">
const first = 1;
</script>

<template>
	{{ first.toFixed() }}
	<!-- @vue-expect-error -->
	{{ second }}
</template>

<script setup lang="ts">
const second: string = 1;
</script>

<template>
	{{ second.toFixed() }}
</template>
