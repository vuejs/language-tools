<template>
	<b @click="if (a) { b(); }" />
	<b v-on:click="const c = a; for (const d of c) b(d);" />
	<b @click.stop="a = 1" @update:show="show = $event" />
	<b @click="b" @keyup.enter="b(a, $event)" @input="e => { if (e) b(e); }" />
	<b v-on="{ click: b }" :a="b(a)" />
</template>
