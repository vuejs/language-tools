<script setup lang="ts">
defineProps<{ href?: string; size?: number }>();
defineEmits<{ visit: [url: string] }>();
</script>
