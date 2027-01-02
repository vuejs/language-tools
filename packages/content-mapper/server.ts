import { vueContentMapper } from './lib/mapper/vueContentMapper.js';
import { runMapperServer } from './lib/server/stdioServer.js';

runMapperServer(vueContentMapper);
