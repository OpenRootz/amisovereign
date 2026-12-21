import { describe, expect, it } from 'vitest';
import { kindClass, kindLabel, youHost } from '../src/lib/kind.ts';

describe('kind of offer', () => {
  it('tells software you host from installed apps and services', () => {
    const of = (kind: 'service' | 'software', self_hostable: boolean) => {
      const p = { kind, self_hostable };
      return [youHost(p), kindLabel(p), kindClass(p)];
    };
    expect(of('software', true)).toEqual([true, 'Self-hosted', 'tag-software']);
    expect(of('software', false)).toEqual([false, 'Installed app', 'tag-software']);
    // A service that can also be self-hosted is still run by its operator here.
    expect(of('service', true)).toEqual([false, 'Service', 'tag-service']);
  });
});
