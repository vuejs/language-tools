<template>
  <script type="text/x-template">
    <div class="a">{{ b }}</div>
  </script>
  <script type="application/json">
    {"a": [1, 2]}
  </script>
  <script type="text/typescript">
    const a: number = 1
  </script>
  <script type="text/x-template"><div class="a">{{ b }}</div></script>
  <script type="application/json">{"a": [1, 2]}</script>
  <script type="module">import a from 'b'</script>
  <script type="module">
    import a from 'b'
  </script>
  <script lang="ts">const a: number = 1</script>
  <span :a="b">{{ c }}</span>
</template>
<script>
const z = 1
</script>
