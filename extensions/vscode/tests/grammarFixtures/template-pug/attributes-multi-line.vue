<template lang="pug">
div(:class="{
  a: b }" title="x")
div(style="color: red;
  margin: 0;" title="x")
div(v-if:a.b="c" :[d].e="f" @x.y="g")
div(v-else-if.m="c" v-foo:bar.baz="h" v-x:[a].b="c" :a:b="c")
div(style='color: red' class=x)
div(style=
  "color: red;")
div(:a=
  "b")
div(:a=
"b" style=
'color: red;')
div(style=color)
span {{ x }}
</template>
