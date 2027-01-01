// client/src/testUtils/declared.js
// What the modules declare (server/modules/), for a test. The client is built without any
// part of the server and gets the declarations with the plant's settings; a test reads the
// same files, so what the client's tests check is what the server will send.

import { createRequire } from 'node:module';
import path from 'node:path';

const registry = createRequire(import.meta.url)(path.resolve(__dirname, '../../../server/modules'));

/** Every page, as the client is sent it: { path, page, any, module, menu } */
export const declaredPages = () => registry.forClient().pages;

/** The menus and their sections, as the client is sent them */
export const declaredMenus = () => registry.forClient().menus;

/** A plant for createScreen's `plant`: every declared page, with these modules on */
export const plantWith = (modules = {}) => ({ modules, registry: registry.forClient() });
