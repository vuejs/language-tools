<template>
  <div v-pre>{{ raw }}</div>
  <div :a="b" v-pre @c="d">{{ raw }}</div>
  <div v-pre>
    <span :a="b" @c="d">{{ raw }}</span>
    <MyComp v-if="x">{{ raw }}</MyComp>
  </div>
  <div v-pre>
    <div>{{ raw }}</div>
    {{ raw }}
  </div>
  <p>{{ compiled }}</p>
  <img v-pre :src="raw">
  <p>{{ compiled }}</p>
</template>
