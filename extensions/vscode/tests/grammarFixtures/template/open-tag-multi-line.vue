<template
  class="x">
  <div :a="b">{{ c }}</div>
</template>

<template
  lang="pug">
div(:a="b") {{ c }}
</template>

<template
  lang="ejs">
  <div :a="b">{{ c }}</div>
</template>

<template
  lang="pug">div {{ c }}</template>

<template
  lang="ejs"><div>{{ c }}</div></template>
