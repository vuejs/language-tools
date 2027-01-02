<script lang="ts" src="./script-src.ts"></script>

<template>
	<div>
		<ScriptSrc foo="a" />
		<!-- foo is missing -->
		<ScriptSrc />
		<!-- foo is a string -->
		<ScriptSrc :foo="1" />
	</div>
</template>
