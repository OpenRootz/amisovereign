// Browser side of the official registers on a tool page (Registers.astro): which have ended, and which the visitor sees first.
import cfg from 'virtual:site-config';
import { expandTrust, isOwnAuthority } from './evaluate.ts';

export function initRegisters() {
  const today = new Date().toISOString().slice(0, 10);
  for (const el of document.querySelectorAll<HTMLElement>('.register-ended')) el.hidden = el.dataset.until! >= today;

  // Only registers run by authorities within the visitor's trust, the others on request. All without a perspective.
  const registers = [...document.querySelectorAll<HTMLElement>('.registers > li')];
  const note = document.querySelector<HTMLElement>('.registers-other');
  if (note) {
    const text = note.querySelector('span')!;
    const button = note.querySelector('button')!;
    let showAll = false;
    const filterRegisters = () => {
      const { trust } = document.body.dataset;
      const own = trust ? expandTrust(trust.split(' '), cfg.blocs) : null;
      const other = registers.filter((li) => own && !isOwnAuthority(li.dataset.jurisdiction!, own));
      for (const li of registers) li.hidden = !showAll && other.includes(li);
      note.hidden = other.length === 0;
      const count = `${other.length} ${other.length === 1 ? 'register' : 'registers'}`;
      text.textContent =
        other.length === registers.length
          ? `No entry in a register from your chosen location. Listed in ${count} from elsewhere.`
          : `Also listed in ${count} from outside your chosen location.`;
      button.textContent = showAll ? 'Hide' : 'Show';
      button.setAttribute('aria-expanded', String(showAll));
    };
    button.addEventListener('click', () => {
      showAll = !showAll;
      filterRegisters();
    });
    filterRegisters();
    document.addEventListener('verdicts', filterRegisters);
  }
}
