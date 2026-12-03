<template>
	<div :a.[b.c]="x">y</div>
	<div :a.[b]="x">y</div>
	<div @a.[b].c="x">y</div>
	<div v-on:a.[b.c]="x">y</div>
	<div :[a.b].c="x">y</div>
	<div :a[b.c]="x">y</div>
	<div :x.a[b.c]="x">y</div>
</template>
