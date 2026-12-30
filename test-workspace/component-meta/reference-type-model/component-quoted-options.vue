<script setup lang="ts">
defineModel<string>('single', { 'default': 'a' });
defineModel<string>('double', { "default": 'b' });
defineModel<string>('computed', { ['default']: 'c' });
defineModel<string[]>('method', {
	'default'() {
		return ['d'];
	},
});
defineModel<string>('required', { 'required': true });
</script>
