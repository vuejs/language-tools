<template lang="pug">
script.
  window.vm = createApp({ setup () { return { ...foo } } })
script(type="module").
  import foo from './foo.js'
  const style = ok ? foo : bar
  load()
    .then(x => x)
style.
  .foo > a:hover { color: #fff }
style(media="print").
  #bar { margin: 0 }
div(:foo="bar" @click="baz")
</template>
