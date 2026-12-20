const raw = {
	export: '',
	base: '',
	components: '',
	componentsOption: '',
	ctx: '',
	directives: '',
	directivesOption: '',
	dotValueBindings: '',
	dollars: '',
	exposed: '',
	handle: '',
	helpers: '',
	internal: '',
	missing: '',
	intrinsics: '',
	parts: '',
	propDefaults: '',
	propsOption: '',
	scope: '',
	self: '',
	setup: '',
	src: '',
	template: '',
	vForItem: '',

	Elements: '',
	EmitProps: '',
	Exported: '',
	Fallthrough: '',
	GlobalComponents: '',
	LocalComponents: '',
	ChildrenProp: '',
	PluginEmits: '',
	PluginProps: '',
	Result: '',
	Scope: '',
	Setup: '',
	SetupResult: '',
	StyleScopedClasses: '',

	// #region global template helper types
	PrettifyGlobal: '',
	// #endregion
};

/** The types of `__VLS_helpers`. */
const helperTypes = {
	// #region template helper types
	Attrs: '',
	BuiltInDirectives: '',
	Constructable: '',
	DeclaredEmits: '',
	EmitsOption: '',
	EmitsToProps: '',
	EventArgs: '',
	ExtractComponentContext: '',
	ExtractComponentProps: '',
	FtCallOf: '',
	FtDeclaredProps: '',
	FtGiven: '',
	FtGivenForms: '',
	FtGivenMaybeSelf: '',
	FtGivenSelf: '',
	FtNeeds: '',
	FtNeedsNotSelf: '',
	FtNotSelf: '',
	FtTarget: '',
	Globals: '',
	ModelWriteBack: '',
	NativeElementProps: '',
	NormalizeEmits: '',
	OptionAssets: '',
	PickNotAny: '',
	ResolveAssets: '',
	ResolveEmits: '',
	ResolveEvent: '',
	ShortEmits: '',
	SpreadMerge: '',
	WithComponent: '',
	WithDotValue: '',
	// #endregion
};

/** The values of `__VLS_helpers`. */
const helpers = {
	// #region template helper values
	asDefaultFactory: '',
	attributeKey: '',
	asFunctionalComponent0: '',
	asFunctionalDirective: '',
	asFunctionalElement0: '',
	asFunctionalSlot: '',
	directiveBindingRestFields: '',
	directiveHookArgsRest: '',
	ftForms: '',
	ftNames: '',
	functionalComponentArgsRest: '',
	looseToNumber: '',
	nonNull: '',
	resolveDynamicComponent: '',
	setupScope: '',
	tryAsConstant: '',
	unwrap: '',
	vFor: '',
	vSlot: '',
	withAttrs: '',
	withDataAttributes: '',
	// #endregion
};

export const names = Object.fromEntries([
	...Object.keys(raw).map(key => [key, `__VLS_${key}`]),
	...Object.keys(helperTypes).map(key => [key, `__VLS_helpers.__VLS_${key}`]),
	...Object.keys(helpers).map(key => [key, `__VLS_helpers.${key}`]),
]) as typeof raw & typeof helperTypes & typeof helpers;

/**
 * The names of the identifiers that the codegen plugins of a file declare, for each plugin: `__VLS_<hint>`, or that
 * with `$<n>` when the generated code or a plugin before took it. The same hint of a plugin is the same name.
 */
export function createPluginNames(): (plugin: string) => (hint: string) => string {
	const taken = new Set<string>(Object.values(names));
	return plugin => {
		const own = new Map<string, string>();
		return hint => {
			if (typeof hint !== 'string' || !/^[A-Za-z_]\w*$/.test(hint)) {
				throw new TypeError(
					`The codegen plugin '${plugin}' named ${JSON.stringify(hint)}, which is not an identifier without '$'.`,
				);
			}
			let name = own.get(hint);
			if (name === undefined) {
				name = `__VLS_${hint}`;
				for (let n = 1; taken.has(name); n++) {
					name = `__VLS_${hint}$${n}`;
				}
				taken.add(name);
				own.set(hint, name);
			}
			return name;
		};
	};
}
