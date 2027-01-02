<script setup lang="ts">
defineProps<{ cb: (n: number) => void; req: string }>();
defineEmits<{ done: [n: number] }>();
defineSlots<{ default(props: { n: number }): any }>();
</script>
