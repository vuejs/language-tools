<template lang="html">
	<div @click></div>
	<div @click="{}"></div>
	<div @click="log('hello'); log('world');"></div>
	<div #default></div>
	<div #default="args"></div>
	<div #></div>
	<div #="args"></div>
	<div :key></div>
	<div :key="{}"></div>
	<div v-if="true"></div>
	<div v-else-if="true"></div>
	<div v-else></div>
	<div v-for="n in []"></div>
	<div v-if="true" v-else-if="true" v-else></div>
	<div :foo="':foo=123'"></div>
	<div :foo="[{ bar: []}]"></div>
	<div .prop="[1, 2]"></div>
	<p>{{ message }}</p>
</template>
