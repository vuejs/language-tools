<template lang="pug">
div(v-pre) {{ raw }}
div(:a="b", v-pre)
  span(@c="d") {{ raw }}

  p {{ raw }}
p {{ compiled }}
</template>
