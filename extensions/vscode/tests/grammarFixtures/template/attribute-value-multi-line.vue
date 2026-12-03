<template>
  <div title="a
    b" class='c
    d'></div>
  <div title=
    "a" class=
    'b' id=
    c></div>
  <div :class="{
    a: b }" :title='x +
    y'></div>
  <div :class=
    "a" @click=
    'go()' v-if=
    ok></div>
  <div :class=
"a" title=
'b'></div>
  <div style="color: red;
    margin: 0;"></div>
  <div style='color: red;
    margin: 0;'></div>
  <div style=
    "color: red;" title="t"></div>
  <div style=
    color:red title="t"></div>
  <div style=
"color: red;" title="t"></div>
  <div :title="x +
    y"></div>
  <span :a="b">{{ c }}</span>
</template>
