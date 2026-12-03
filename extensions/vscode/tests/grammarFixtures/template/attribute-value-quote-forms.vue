<template>
  <div title='a' class=b id="c"></div>
  <div :title='a + 1' :class=b @click='go()' v-if='ok'></div>
  <div v-on:click='go' v-bind:[k]='v' #default='{ a }' v-slot:x='y'></div>
  <div v-if:[k]='a' v-else-if:x.y='b' v-for:a='i in 3'></div>
  <Comp :a.prop='1' @b.stop='go' .c='d' v-model:e.trim='f' />
</template>

<script setup lang="ts" generic='T'>
const a = 1
</script>
