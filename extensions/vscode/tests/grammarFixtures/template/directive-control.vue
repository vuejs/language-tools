<template>
	<p v-if="ok">Yes</p>
	<p v-else-if="maybe">Maybe</p>
	<p v-else>No</p>
	<li v-for="item in items" :key="item.id">{{ item.name }}</li>
	<div v-if="true"></div>
	<div v-else-if="true"></div>
	<div v-else></div>
	<div v-for="n in []"></div>
	<div v-if="true" v-else-if="true" v-else></div>
</template>
