// The language server, which also answers how many components it has the code of in memory.
const { queryObjects } = require('node:v8');
const { VueVirtualCode } = require('@vue/language-core');
require('../index.js');

process.on('message', () => process.send(queryObjects(VueVirtualCode, { format: 'count' })));
