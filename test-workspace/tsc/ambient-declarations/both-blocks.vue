<script lang="ts">
export const shared = 1;

function find(id: number) {
	return id;
}
find(shared);
</script>

<script setup lang="ts">
declare function track(event: string): void;

type Local = { id: number };

declare function find(local: Local): Local;

declare const VERSION: string;
declare const google: any, local: Local;
declare let gtag: ((event: string) => void) | undefined;
declare global {
	interface Window {
		ambientDeclarationsLayer: string[];
	}
}

window.ambientDeclarationsLayer.push(VERSION);
find(local).id.toFixed();
</script>

<template>
	<button @click="gtag?.(VERSION); track(VERSION); google.load()">{{ VERSION.length }} {{ local.id.toFixed() }}</button>
</template>
