// @ts-nocheck: the modules do not exist; only the package.json beside this file matters
import 'some-dev-dependency'; // BAD
import * as path from 'node:path'; // ok
import type { X } from 'some-dev-dependency';
path;
