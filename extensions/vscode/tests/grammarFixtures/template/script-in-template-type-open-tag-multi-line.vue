<template>
  <script
    type="text/x-template">
    <div class="a">{{ b }}</div>
  </script>
  <script
    type="text/x-template"
  >
    <div class="a">{{ b }}</div>
  </script>
  <script
    type="text/x-template"><div class="a">{{ b }}</div></script>
  <script
    type="text/x-template">
    <div class="a">{{ b }}</div></script>
  <span :a="b">{{ c }}</span>
</template>
<script>
const z = 1
</script>
