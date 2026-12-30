<script setup lang="ts">
defineProps<{
	text?: string;
	kebabCase?: string | number;
	flag?: boolean;
	textOrFlag?: string | boolean;
	textOrFalse?: string | false;
	size?: 'small' | 'large';
	count?: number;
}>();
</script>
