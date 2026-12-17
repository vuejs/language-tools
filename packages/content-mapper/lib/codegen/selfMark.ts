import type * as CompilerDOM from '@vue/compiler-dom';
import * as path from 'path-browserify';
import { fnv1a } from '../hash.js';
import { getFileComponentName } from '../names.js';
import { getComponentIsBinding } from '../template/elements.js';

/**
 * The mark (`__VLS_self`) by which a component knows itself among the roots of its own template, however the file
 * refers to it: it only ever compares it with its own. A literal, as a declaration file of another module can print
 * no other identity of a component that it does not name.
 *
 * A component with the mark of another one that is its root would take it for itself, and reject the attributes it
 * passes on. A path from the root of the project would tell the two apart, but the host shares the code of a file
 * between projects, and an absolute path is not the same on two machines; so the mark says what is the same in both
 * places and different in two components: the name of the file, the tags of its roots, and the modules of the imports
 * that may be the component itself (a button of an app around the button of a library around another). An edit of
 * anything else leaves it, and with it the declaration file, as it is.
 */
export function getSelfMark(
	fileName: string,
	maybeSelfSpecifiers: Iterable<string>,
	roots: Iterable<CompilerDOM.ElementNode | null>,
) {
	const rootTags = [...roots].map(node => node && (getComponentIsBinding(node)?.exp.loc.source ?? node.tag));
	return fnv1a(JSON.stringify([
		getFileComponentName(fileName),
		path.basename(fileName),
		[...maybeSelfSpecifiers],
		rootTags,
	])).toString(36);
}
