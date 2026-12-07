import { defineConfig } from 'orval';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const configDir = path.dirname(fileURLToPath(import.meta.url));
import { keepOperations, keepTaggedOperations } from './src/openapi/keep-tagged-operations';

const PUBLISHING_TAG = 'content-seo-publishing';
const publishingOnly = keepTaggedOperations(PUBLISHING_TAG);

// The web app sign-in dialog (WebAppAuthDialog) calls these MindAI auth operations itself.
const AUTH_TAG = 'auth';
const webAppAuthOnly = keepOperations([
  'AuthController_login',
  'AuthController_register',
  'AuthController_handOff',
  'AuthController_googleStart',
  'AuthController_appleStart',
]);

const specTarget =
  process.env.MINDAI_SPEC_URL?.trim() || path.join(configDir, 'src/openapi/mindai.json');

export default defineConfig({
  contentPublishing: {
    input: {
      target: specTarget,
      parserOptions: { validate: false },
      filters: {
        tags: [PUBLISHING_TAG],
      },
      override: { transformer: publishingOnly },
    },
    output: {
      target: './src/api/generated/content-publishing.ts',
      schemas: './src/api/generated/model',
      clean: true,
      client: 'fetch',
      mode: 'single',
      override: {
        mutator: {
          path: './src/api/content-publishing-fetch.ts',
          name: 'contentPublishingFetch',
        },
        fetch: {
          includeHttpResponseReturnType: false,
          forceSuccessResponse: false,
        },
      },
    },
  },
  contentPublishingZod: {
    input: {
      target: specTarget,
      parserOptions: { validate: false },
      filters: {
        tags: [PUBLISHING_TAG],
      },
      override: { transformer: publishingOnly },
    },
    output: {
      target: './src/api/generated/content-publishing.zod.ts',
      client: 'zod',
      mode: 'single',
      fileExtension: '.zod.ts',
      override: {
        zod: {
          strict: {
            response: true,
          },
        },
      },
    },
  },
  webAppAuthZod: {
    input: {
      target: specTarget,
      parserOptions: { validate: false },
      filters: {
        tags: [AUTH_TAG],
      },
      override: { transformer: webAppAuthOnly },
    },
    output: {
      target: './src/api/generated/web-app-auth.zod.ts',
      client: 'zod',
      mode: 'single',
      fileExtension: '.zod.ts',
      override: {
        zod: {
          strict: {
            response: true,
          },
        },
      },
    },
  },
});
