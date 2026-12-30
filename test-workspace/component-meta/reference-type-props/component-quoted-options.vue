<script setup lang="ts">
defineProps({
	single: { type: String, 'default': 'a' },
	computed: { type: String, ['default']: 'b' },
	method: {
		type: Array,
		'default'() {
			return ['c'];
		},
	},
	required: { type: String, 'required': true },
});
</script>
