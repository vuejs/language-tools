<template>
	<div :[attr]="value"></div>
	<div @[event]="handler"></div>
	<div v-a:[c]></div>
	<div :[1]="value"></div>
	<div v-a:[({a:1}).a]="1"></div>
	<div v-a:[({a:1}).a].d="[1, 2]"></div>
	<div @[({a:1}).a].d="[1, 2]" v-d:[2]="3"></div>
</template>
