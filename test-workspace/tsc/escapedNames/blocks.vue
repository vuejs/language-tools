<script src="./it's.ts" lang="ts"></script>

<template>
	<p :class="foo" />
	<!-- @vue-expect-error -->
	<p :class="foo.notExist" />
</template>

<style module="a'b" src="./it's.css"></style>

<style module>
@import "./it's.css";
.a { color: red; }
</style>
