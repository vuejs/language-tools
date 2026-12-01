<script lang="ts" src="./typescript.ts"></script>

<template>
	{{ foo }}
	<!-- @vue-expect-error -->
	{{ bar }}
	<LocalChild label="ok" />
	<local-child label="ok" />
	<!-- @vue-expect-error -->
	<LocalChild :label="foo" />
	<!-- @vue-expect-error -->
	<LocalChild />
	<!-- @vue-expect-error -->
	<Unregistered />
</template>
