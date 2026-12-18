<script setup lang="ts" generic="X">
defineProps<{ items: X[]; cb: (x: X) => void }>();
</script>
