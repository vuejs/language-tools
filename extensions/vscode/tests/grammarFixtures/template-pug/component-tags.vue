<template lang="pug">
MyComp(:a="b") text
  my-comp.cls#id(
    v-if="c"
  ) text
  Foo= msg
  li: MyComp(a="1"): span x
  KeepAlive: component(:is="c")
  Transition
  Teleport(to="body")
  Div
  DIV
  clippath
  clipPath
  div
  slot
  template(#a): MyComp
  Foo.Bar
  svg:rect
  p #[MyComp(b="2") inline] and #[span x] #[Foo: Bar]
  | MyComp in text
  |MyComp
  //- MyComp
  // MyComp
  each Item in items
  if Cond
  else
  case c
    when 1
  block Foo
  include Foo
  mixin Foo(a)
  +Foo(a)
  - var Foo = 1
  Foo = expr
  MyComp(v-pre) {{ raw }}
    Child
DotBlock.
  Thanks.
  Done.
div
  DotBlock(a="b").
    Thanks.
</template>
