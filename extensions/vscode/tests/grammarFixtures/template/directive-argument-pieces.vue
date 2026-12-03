<template>
  <div :a:v-b="x">y</div>
  <div :a@v-b="x">y</div>
  <div :a#v-b="x">y</div>
  <div :a[b]="x">y</div>
  <div :a[b]:v-c="x">y</div>
  <div :a.b:v-c="x">y</div>
  <div v-bind:a:v-b="x">y</div>
  <div v-bind:a[b]="x">y</div>
  <div v-bind:a.b:v-c="x">y</div>
  <div v-if:a:v-b="x">y</div>
  <div v-if:a[b]="x">y</div>
  <div @a:v-b="x">y</div>
  <div #a:v-b="x">y</div>
</template>
