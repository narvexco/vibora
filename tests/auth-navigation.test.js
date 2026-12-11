import test from 'node:test';
import assert from 'node:assert/strict';
import { getPostAuthDestination } from '../src/lib/auth-navigation.js';

test('post-auth navigation allows only the intended internal AI return route', () => {
  assert.equal(getPostAuthDestination('/ai-tools', 'freelancer'), '/ai-tools');
  assert.equal(getPostAuthDestination('/ai-tools', 'client'), '/ai-tools');
  assert.equal(getPostAuthDestination('https://attacker.example', 'freelancer'), '/app');
  assert.equal(getPostAuthDestination('//attacker.example', 'client'), '/projects');
});
