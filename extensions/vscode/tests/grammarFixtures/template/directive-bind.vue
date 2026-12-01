<template>
	<img :src="url" :alt="text">
	<div v-bind="{ id: someProp, 'other-attr': otherProp }"></div>
	<div :key></div>
	<div :key="{}"></div>
	<div :foo="':foo=123'"></div>
	<div :foo="[{ bar: []}]"></div>
	<div :xlink:special.d="3"></div>
</template>
