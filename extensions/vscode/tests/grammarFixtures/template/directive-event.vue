<template>
	<button @click="count++">Add</button>
	<button @click.once="go()">Go</button>
	<form @submit.prevent="onSubmit"></form>
	<div @click></div>
	<div @click="{}"></div>
	<div @click="log('hello'); log('world');"></div>
</template>
