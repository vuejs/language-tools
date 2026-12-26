<template lang="pug">
b(@click="if (a) { b(); }", v-on:click="const c = a; b(c);")
b(@click.stop="a = 1", v-on="{ click: b }")
</template>
