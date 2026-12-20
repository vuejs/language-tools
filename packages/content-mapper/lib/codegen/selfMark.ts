import { fnv1a } from '../hash.js';

/**
 * The mark of a component: by it the component knows itself among the roots of its own template, however the file
 * refers to it (`__VLS_self`, on the component), and a lookup knows the components it has passed (`__VLS_ftOf`,
 * beside the link of the component: `__VLS_FtRest`). A literal, as a declaration file of another module can print no
 * other identity of a component that it does not name.
 *
 * Two components that one lookup passes must not have the same mark: the second would be taken for the first, and
 * the attributes it receives rejected. So the mark is made of what names the component and no other (`identity`:
 * `createComponentIdentities`), and of nothing else: an edit of the file leaves it, and with it the declaration file,
 * as it is. Two hashes of 32 bits, so that two of the components of a program having the same one is out of reach.
 */
export function getSelfMark(identity: string) {
	return fnv1a(identity).toString(36) + fnv1a(`${identity}\0`).toString(36);
}
