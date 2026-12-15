import { describe, expect, it } from 'vitest';
import { htmlToMarkdown, markdownPath } from '../src/lib/markdown.ts';

const page = (main: string, head = '<link rel="canonical" href="https://amisovereign.org/products/x/">') =>
  `<!doctype html><html><head>${head}</head><body><nav>Menu</nav><main>${main}</main><footer>Foot</footer></body></html>`;

describe('markdownPath', () => {
  it('maps page paths to their markdown address', () => {
    expect(markdownPath('/')).toBe('/index.md');
    expect(markdownPath('/about/')).toBe('/about.md');
    expect(markdownPath('/products/proton-drive/')).toBe('/products/proton-drive.md');
  });
});

describe('htmlToMarkdown', () => {
  it('keeps only the main content and adds the source line', () => {
    const md = htmlToMarkdown(page('<h1>Tool</h1><p>Fact.</p>'))!;
    expect(md).toContain('# Tool');
    expect(md).toContain('Fact.');
    expect(md).not.toContain('Menu');
    expect(md).toContain('https://amisovereign.org/products/x/');
  });

  it('drops controls and browser-only parts, keeps hidden tab panels', () => {
    const md = htmlToMarkdown(
      page(
        '<div data-md="skip">Viewing as</div><button>Click</button><p hidden>Empty</p>' +
          '<section role="tabpanel" hidden><p>Panel</p></section>',
      ),
    )!;
    expect(md).not.toMatch(/Viewing as|Click|Empty/);
    expect(md).toContain('Panel');
  });

  it('writes flags as country names and separates inline elements', () => {
    const md = htmlToMarkdown(
      page('<p><span>controlled by</span><img alt="Switzerland" src="ch.svg"><strong>Org</strong></p>'),
    )!;
    expect(md).toContain('controlled by Switzerland **Org**');
  });

  it('links pages to their markdown version, but not filtered views', () => {
    const md = htmlToMarkdown(page('<p><a href="/laws/#x">Law</a> <a href="/?cat=cms">CMS</a></p>'))!;
    expect(md).toContain('(https://amisovereign.org/laws.md#x)');
    expect(md).toContain('(https://amisovereign.org/?cat=cms)');
  });

  it('writes links in long lists marked as text as their text only', () => {
    const md = htmlToMarkdown(
      page('<p data-md="text"><a href="/products/a/">A</a>, <a href="/products/b/"><span>B</span></a></p>'),
    )!;
    expect(md).toContain('A, B');
    expect(md).not.toContain('/products/a');
  });

  it('skips pages kept out of search engines', () => {
    expect(htmlToMarkdown(page('<h1>404</h1>', '<meta name="robots" content="noindex">'))).toBeUndefined();
  });
});
