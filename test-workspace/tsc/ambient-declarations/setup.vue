<script setup lang="ts">
declare function track(event: string): void;

type Local = { id: number };

declare const VERSION: string;
declare const google: any, local: Local;
declare let gtag: ((event: string) => void) | undefined;
declare global {
	interface Window {
		ambientDeclarationsLayer: string[];
	}
}

window.ambientDeclarationsLayer.push(VERSION);

UNTIL.toFixed();
declare const UNTIL: number;

// @ts-expect-error
declare function missing(): Missing;
</script>

<template>
	<button @click="gtag?.(VERSION); track(VERSION); google.load()">{{ VERSION.length }} {{ local.id.toFixed() }}</button>
</template>
