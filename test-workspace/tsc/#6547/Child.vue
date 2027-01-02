<script setup lang="ts">
const name = 'data-id';
</script>

<template>
	<slot :data-id="42" data-label="a" />
	<slot name="dynamic" :[name]="42" />
</template>
