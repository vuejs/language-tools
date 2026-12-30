import { createContentMapper } from './contentMapper.js';
import { toOptionDiagnostics } from './optionDiagnostics.js';
import { vueContentMapperInfo } from './vueContentMapperInfo.js';

/** The `.vue` content mapper: Vue single-file components, registered for `.vue` by the host. */
export const vueContentMapper = createContentMapper({
	...vueContentMapperInfo,
	toOptionDiagnostics,
});

export const openProject = vueContentMapper.openProject;
export const closeProject = vueContentMapper.closeProject;
export const transformVue = vueContentMapper.transform;
