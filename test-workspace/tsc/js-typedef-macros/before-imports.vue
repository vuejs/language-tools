<script setup>
/** @typedef {import('./types').Item} Item */

import { exactType } from '../shared';

const props = defineProps({ id: { type: Number, required: true } });
/** @type {Item} */
const item = { id: props.id };
exactType(item.id, /** @type {number} */ (0));
</script>
