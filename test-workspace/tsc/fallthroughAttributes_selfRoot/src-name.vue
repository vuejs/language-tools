<script lang="ts" src="./src-name.ts"></script>

<template>
	<!-- The component is that of the `src` file: a tag with the name of this file is checked against its props. -->
	<SrcName v-if="depth > 1" :depth="depth - 1" />
	<!-- @vue-expect-error -->
	<SrcName v-else-if="depth" :depth="'x'" />
	<div v-else></div>
</template>
