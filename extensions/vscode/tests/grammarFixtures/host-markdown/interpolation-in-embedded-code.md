---
title: '{{ count }} items'
---

<script setup>
const label = '{{ count }}'
</script>

<style>
.a::after { content: '{{ count }}' }
</style>

{{ count }} items
