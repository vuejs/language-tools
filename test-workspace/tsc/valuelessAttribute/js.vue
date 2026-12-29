<script setup lang="js">
// @ts-check
</script>

<template>
	<img src="./a.png" alt crossorigin>
	<iframe src="./a.html" sandbox allowfullscreen></iframe>

	<!-- @vue-expect-error a type that takes neither is still reported -->
	<img src="./a.png" loading>
</template>
