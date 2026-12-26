import { manejar } from '../../lib/api.mjs';
import { storeBlobs } from '../../lib/store-blobs.mjs';

export default (req, context) => manejar(req, { store: storeBlobs(), env: process.env, ip: context.ip });

export const config = { path: '/api/*' };
