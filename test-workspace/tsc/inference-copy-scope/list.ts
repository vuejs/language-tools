// A component whose type parameter only a construct call infers from the props.
export declare const List: new<X>(props: { items: X[] }) => {
	$props: { items: X[] };
	$slots: { default?(props: { item: X }): any };
};
