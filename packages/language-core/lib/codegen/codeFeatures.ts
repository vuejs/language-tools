import type { VueCodeInformation } from '../types';

export const codeFeatures = defineCodeFeatures({
	full: {
		verification: true,
		completion: true,
		semantic: true,
		navigation: true,
		structure: true,
		format: true,
	},
	/** @internal */
	all: {
		verification: true,
		completion: true,
		semantic: true,
		navigation: true,
	},
	/** @internal */
	importCompletionOnly: {
		__importCompletion: true,
	},
	/** @internal */
	instanceCompletionOnly: {
		__instanceCompletion: true,
	},
	/** @internal */
	verification: {
		verification: true,
	},
	/** @internal */
	completion: {
		completion: true,
	},
	/** @internal */
	withoutCompletion: {
		verification: true,
		semantic: true,
		navigation: true,
	},
	/** @internal */
	navigation: {
		navigation: true,
	},
	/** @internal */
	navigationWithoutRename: {
		navigation: { shouldRename: () => false },
	},
	/** @internal */
	escapedClassName: {
		navigation: { shouldRename: () => false },
		__renameRefusal: 'escapedClassName',
	},
	/**
	 * A place that other code leads to, and that has no name of its own to rename or to highlight.
	 * @internal
	 */
	navigationTarget: {
		navigation: { shouldRename: () => false, shouldHighlight: () => false },
	},
	/** @internal */
	navigationAndCompletion: {
		navigation: true,
		completion: true,
	},
	/** @internal */
	navigationAndVerification: {
		navigation: true,
		verification: true,
	},
	/** @internal */
	withoutNavigation: {
		verification: true,
		completion: true,
		semantic: true,
	},
	/** @internal */
	semanticWithoutHighlight: {
		semantic: { shouldHighlight: () => false },
	},
	/** @internal */
	withoutHighlight: {
		semantic: { shouldHighlight: () => false },
		verification: true,
		navigation: true,
		completion: true,
	},
	/** @internal */
	withoutHighlightAndCompletion: {
		semantic: { shouldHighlight: () => false },
		verification: true,
		navigation: true,
	},
	/** @internal */
	withoutSemantic: {
		verification: true,
		navigation: true,
		completion: true,
	},
	/** @internal */
	structure: {
		structure: true,
	},
	/** @internal */
	structureAndFormat: {
		structure: true,
		format: true,
	},
	/** @internal */
	format: {
		format: true,
	},
	/** @internal */
	doNotReportExcessProperties: {
		verification: {
			// https://typescript.tv/errors/#ts2353
			// https://typescript.tv/errors/#ts2561
			// Before 5.3 TypeScript has no error of its own for a property that the parameter of a call does not have, and
			// reports that of the argument at the property: https://typescript.tv/errors/#ts2345
			shouldReport: (_source, code) => !['2345', '2353', '2561'].includes(String(code)),
		},
	},
	/** @internal */
	doNotReportTs1184: {
		verification: {
			// https://typescript.tv/errors/#ts1184
			shouldReport: (_source, code) => String(code) !== '1184',
		},
	},
	/** @internal */
	doNotReportTs6133: {
		verification: {
			// https://typescript.tv/errors/#ts6133
			shouldReport: (_source, code) => String(code) !== '6133',
		},
	},
	/** @internal */
	doNotReportTs2559: {
		verification: {
			// https://typescript.tv/errors/#ts2559
			shouldReport: (_source, code) => String(code) !== '2559',
		},
	},
});

/** @deprecated use `codeFeatures.full` instead */
export const allCodeFeatures = codeFeatures.full;

function defineCodeFeatures<T extends Record<string, VueCodeInformation>>(features: T) {
	return features as {
		[K in keyof T]: VueCodeInformation;
	};
}
