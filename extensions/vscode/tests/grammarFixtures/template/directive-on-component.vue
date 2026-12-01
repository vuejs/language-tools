<template>
	<Child :show="open" :large="true" @update:show="open = $event" v-model:title.trim="title" />
	<my-comp :foo="1" @bar.once="go()"></my-comp>
	<Component :is="flag ? 'A' : 'B'" style="background: pink" />
</template>
