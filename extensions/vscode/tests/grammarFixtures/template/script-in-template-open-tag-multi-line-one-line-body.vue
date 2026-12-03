<template>
  <script
    type="module">const a = 1</script>
  <script
    type="module"
  >const a = 1</script>
  <script
    type="module"
  >
    const a = 1
  </script>
  <script
    type="module">const a = 1
    const b = 2
  </script>
  <span :a="b">{{ c }}</span>
</template>
<script>
const z = 1
</script>
