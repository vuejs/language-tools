<script setup lang="ts">
import { count } from './constants';

function takeString(_callback: () => string) {}
function takeStringOfDefault(_callback: (x?: number) => string) {}
</script>

<template>
	<div v-if="count" />
	<!-- a callback that returns a narrowed binding of the wrong type is reported, whatever its shape -->
	<!-- @vue-expect-error -->
	{{ takeString(() => count) }}
	<!-- @vue-expect-error -->
	{{ takeString(() => { return count; }) }}
	<!-- @vue-expect-error -->
	{{ takeString(async () => count) }}
	<!-- @vue-expect-error -->
	{{ takeStringOfDefault((x = count) => x) }}
	<!-- @vue-expect-error -->
	{{ takeString(function () { return count; }) }}
</template>
