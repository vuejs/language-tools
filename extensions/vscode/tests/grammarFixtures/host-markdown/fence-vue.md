# Title

```vue
<template>
  <div v-if="ok" :class="{ a: b }" @click="go($event)" #slot="{ x }">{{ msg + 1 }}</div>
  <input v-model.trim="name" v-on:keyup.enter="send" />
  <!-- comment -->
</template>

<script setup lang="ts">
const a: number = 1
</script>

<style scoped>
.a { color: v-bind(c); }
</style>
```

After {{ outside }} text.
