<script setup lang="ts">
// a VDOM component that exposes members named like those of Vue's `VaporComponentInstance`
defineSlots<{ default(p: { x: number }): any }>();
defineEmits<{ ping: [n: number] }>();
defineExpose({ slots: 1, emit: 2, exposed: 3, exposeProxy: 4 });
</script>
