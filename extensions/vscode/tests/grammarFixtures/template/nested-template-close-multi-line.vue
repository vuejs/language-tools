<template>
  <div>
    <template v-if="a"><b /></template
    >
    <template v-else>
      <i />
    </template
    >
    <span :a="b">{{ c }}</span>
  </div>
</template>
