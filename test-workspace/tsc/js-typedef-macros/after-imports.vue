<script setup>
import { exactType } from '../shared';

/** @typedef {import('./types').Item} Item */
/** @typedef {Item['id']} ItemId */

const props = defineProps({ id: { type: Number, required: true } });
/** @type {ItemId} */
const id = props.id;
exactType(id, /** @type {number} */ (0));
</script>
