<script setup lang="ts" generic="T">
defineProps({
	foo: { type: Number, default: 1 },
	bar: { type: Object as () => T, required: true },
});
</script>
