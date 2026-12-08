<script lang="ts">
export default { name: 'GenericMixed' };
</script>

<script setup vapor generic="T" lang="ts">
defineProps<{ item: T }>();
</script>
