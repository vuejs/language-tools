// What a library built without the link declares: the shapes of vue-tsc's declarations and of vue-router.
import type {
	AllowedComponentProps,
	ComponentCustomProps,
	ComponentOptionsMixin,
	DefineComponent,
	PublicProps,
	VNode,
	VNodeProps,
} from 'vue';

export declare const LibButton: DefineComponent<
	{ size?: number },
	{},
	{},
	{},
	{},
	ComponentOptionsMixin,
	ComponentOptionsMixin,
	{ pick: (n: number) => true },
	string,
	PublicProps
>;
export interface RouterLinkProps {
	to: string;
	replace?: boolean;
	size?: number;
}
export declare const RouterLink: {
	new(): {
		$props: AllowedComponentProps & ComponentCustomProps & VNodeProps & RouterLinkProps;
		$slots: { default?: () => VNode[] };
	};
};
