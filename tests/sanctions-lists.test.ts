import { describe, expect, it } from 'vitest';
import { ch, complete, eu, ofac, opensanctions, parseCsv, uk, un } from '../scripts/sanctions-lists.ts';

const sdn = (id: string, name: string, type: string) =>
  [id, `"${name}"`, type, '"TEST-EO1"', ...Array<string>(8).fill('-0- ')].join(',');
const END = '\r\n\x1a';

describe('sanctions list readers', () => {
  it('reads quoted CSV fields', () => {
    expect(parseCsv('a,"b, ""c""\nd"\r\ne,f\n')).toEqual([
      ['a', 'b, "c"\nd'],
      ['e', 'f'],
    ]);
  });

  it('reads OFAC entities with their aliases, without persons', () => {
    const list = [sdn('1', 'EXAMPLE LLC', '-0- '), sdn('2', 'DOE, John', '"individual"')].join('\r\n') + END;
    expect(ofac(list, `1,10,"aka","SAMPLE",-0- ${END}`)).toEqual([
      { source: 'ofac-sdn', name: 'EXAMPLE LLC', aliases: ['SAMPLE'], reference: '1', program: 'TEST-EO1' },
    ]);
  });

  it('fails when OFAC adds or drops a column', () => {
    expect(() => ofac(`${sdn('1', 'EXAMPLE LLC', '-0- ')},new`, '')).toThrow('13 columns instead of 12');
    expect(() => ofac(sdn('1', 'EXAMPLE LLC', '-0- '), '1,10,"SAMPLE",-0- ')).toThrow('4 columns instead of 5');
  });

  it('joins the names of one UK entry', () => {
    const header = 'Unique ID,Name 6,Name non-latin script,Designation Type,Regime Name,Date Designated';
    const row = (name: string, type = 'Entity') => `RUS1,${name},,${type},Test,01/01/2024`;
    const text = ['Report Date: 1-Jan-2026', header, row('Example'), row('Sample'), row('Doe', 'Individual')].join(
      '\n',
    );
    expect(uk(text)).toMatchObject([{ name: 'Example', aliases: ['Sample'], reference: 'RUS1' }]);
    expect(() => uk(text.replace('Name 6', 'Name'))).toThrow('Column "Name 6" not found');
  });

  it('reads the UN, EU and Swiss files', () => {
    const entity = '<ENTITY><FIRST_NAME>Example</FIRST_NAME><REFERENCE_NUMBER>QDe.1</REFERENCE_NUMBER></ENTITY>';
    expect(un(`<CONSOLIDATED_LIST><ENTITIES>${entity}</ENTITIES></CONSOLIDATED_LIST>`)).toMatchObject([
      { name: 'Example', aliases: [], reference: 'QDe.1' },
    ]);
    const listed = (code: string, ref: string) =>
      `<sanctionEntity euReferenceNumber="${ref}"><subjectType code="${code}"/>` +
      '<nameAlias wholeName="Example"/><nameAlias wholeName="Sample"/></sanctionEntity>';
    expect(
      eu(`<export generationDate="2026-01-01">${listed('enterprise', 'EU.1')}${listed('person', 'EU.2')}</export>`),
    ).toMatchObject([{ name: 'Example', aliases: ['Sample'], reference: 'EU.1' }]);
    const target = (id: string, rest = '') =>
      `<target ssid="${id}"><entity><identity><name><name-part><value>Example</value></name-part></name></identity></entity>${rest}</target>`;
    const delisted = '<modification modification-type="de-listed"/>';
    expect(ch(`<swiss-sanctions-list>${target('1')}${target('2', delisted)}</swiss-sanctions-list>`)).toMatchObject([
      { name: 'Example', reference: '1' },
    ]);
  });

  it('shows every decision of an OpenSanctions entry', () => {
    const text =
      'id,schema,name,aliases,identifiers,sanctions,first_seen\nx,Company,Example,A;B,1234567;12,old;current,2024-01-01T00:00';
    expect(opensanctions(text, { id: 'ua' })).toMatchObject([
      { aliases: ['A', 'B'], ids: ['1234567'], program: 'old; current', since: '2024-01-01' },
    ]);
  });

  it('does not take an empty or cut-off list for one without matches', () => {
    expect(() => complete('un-xml', un('<html/>'))).toThrow('0 entities');
    expect(() => complete('opensanctions', [])).toThrow('0 entities');
    const entry = { source: 'ofac-sdn' as const, name: 'x', aliases: [], reference: '1' };
    expect(() => complete('ofac-sdn', [entry])).toThrow('at least 5000');
    expect(complete('opensanctions', [entry])).toHaveLength(1);
  });
});
