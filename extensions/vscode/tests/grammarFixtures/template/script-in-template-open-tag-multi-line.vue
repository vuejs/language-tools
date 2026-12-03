<template>
  <div>
    <script
      type="x">const a = 1</script>
    <script
      type="module">const a = 1</script>
    <script
      type="module">
      const a = 1
      foo()</script>
    <span :a="b">{{ c }}</span>
  </div>
</template>

<script setup lang="ts">
const a = 1
</script>
