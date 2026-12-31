import { makeAuth } from '../../../server/auth.js';

export const onRequest = ({ request, env }) => makeAuth(env, request).handler(request);
