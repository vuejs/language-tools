<script setup lang="ts" generic="T">
defineProps<{ items: T[]; first?: T } & ({ kind: 1; open: boolean } | { kind: 2; size?: 'small' | 'large'; text?: string })>();
</script>
