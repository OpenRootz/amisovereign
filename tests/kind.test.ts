import { describe, expect, it } from 'vitest';
import { kindClass, kindLabel, relatedLabel, youHost } from '../src/lib/kind.ts';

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

  it('offers to self-host only related software you can host', () => {
    expect(relatedLabel({ kind: 'software', self_hostable: true })).toBe('Self-host it:');
    expect(relatedLabel({ kind: 'software', self_hostable: false })).toBe('Installed app:');
    expect(relatedLabel({ kind: 'service', self_hostable: false })).toBe('Hosted version:');
    expect(relatedLabel({ kind: 'service', self_hostable: true })).toBe('Hosted version:');
  });
});
