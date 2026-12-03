<template>
  <div>
    <script>const a = 1</script>
    <script>const a = 1</script
    >
    <script>
      const a = 1
    </script>
    <script>
      const a = 1
      foo()</script>
    <script>
      const a = 1
      foo()</script
    >
    <script
      type="x">
      const a = 1
    </script>
    <span :a="b">{{ c }}</span>
  </div>
</template>
