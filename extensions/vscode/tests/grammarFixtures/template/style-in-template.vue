<template>
  <div>
    <style>a { b: c }</style>
    <style>a { b: c }</style
    >
    <style>
      a { b: c }
    </style>
    <style
      media="x">a { b: c }</style>
    <style
      media="x">
      a { b: c }
    </style>
    <style>
      a { b: c }
      d { e: f }</style>
    <style>
      a { b: c }</style
    >
    <style
      media="print">
      .a { color: red; }
      .b { color: blue; }</style>
    <span :a="b">{{ c }}</span>
  </div>
</template>
