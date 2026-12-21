/** What another library than Vue takes the options of a component with, and gives: no constructor. */
export function wrap<T>(options: T): { options: T } {
	return { options };
}
