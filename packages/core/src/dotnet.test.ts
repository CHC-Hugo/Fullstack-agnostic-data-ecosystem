import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { createUserEntityService } from './user-service.js';

it.runIf(process.env.FAE_TEST_DOTNET)('reads a .NET validated User including Unicode and extra fields', async () => {
  const service = createUserEntityService({
    provider: {
      async fetchRawUser(id) {
        const input = JSON.stringify({ id, user_name: '小華', email_address: 'a@example.com', extra: true });
        return JSON.parse(execFileSync(process.env.FAE_TEST_DOTNET!, ['user'], { input, encoding: 'utf8' }));
      },
    },
  });
  await expect(service.fetch('1')).resolves.toEqual({ id: '1', name: '小華', email: 'a@example.com' });
});
