<script setup lang="ts"></script>

<template>
	<img src="./a.png" alt crossorigin>
	<video src="./a.mp4" crossorigin controls muted></video>
	<iframe src="./a.html" sandbox allowfullscreen></iframe>
	<a href="./a.pdf" download hidden draggable>a</a>
	<option value disabled>None</option>

	<!-- @vue-expect-error a type that takes neither is still reported -->
	<img src="./a.png" loading>
	<!-- @vue-expect-error an unknown attribute is still reported -->
	<img unknown>
</template>
