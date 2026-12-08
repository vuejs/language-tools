<template>
	<div @['click']="x">y</div>
	<div :["id"]="x">y</div>
	<div v-on:['a'+b].stop="x">y</div>
	<div v-bind:a'b="x">y</div>
	<div @a.b'c="x">y</div>
	<Comp #['a']="p">y</Comp>
	<div 'a="x">y</div>
	<div v-pre :['a']="x">y</div>
</template>
