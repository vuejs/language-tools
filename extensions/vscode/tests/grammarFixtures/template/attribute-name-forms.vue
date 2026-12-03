<template>
  <div -foo="a" $bar="b" 1x="c" [dyn]="d"></div>
  <svg xlink:href="#a" a.b="c" d@e="f" g#h="i" j[k]l="m" n[o="p"></svg>
  <div v-if:arg.mod="e"></div>
  <div v-else-if:[x].y.z="f" v-for:a="i in 3"></div>
  <div v-foo:[a]="g" v-bar:b.c.d="h" :[k].m="i"></div>
</template>
