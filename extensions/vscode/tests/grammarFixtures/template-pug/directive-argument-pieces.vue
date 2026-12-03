<template lang="pug">
div(:a:v-b="x") y
div(:a@v-b="x") y
div(:a#v-b="x") y
div(:a[b]="x") y
div(:a[b]:v-c="x") y
div(:a.b:v-c="x") y
div(v-bind:a:v-b="x") y
div(v-bind:a[b]="x") y
div(v-bind:a.b:v-c="x") y
div(v-if:a:v-b="x") y
div(v-if:a[b]="x") y
div(@a:v-b="x") y
div(#a:v-b="x") y
</template>
