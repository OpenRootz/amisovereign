// The badges of a tool, in one place for cards, category lists and the tool page.
import { kindClass, kindLabel } from './kind.ts';
import { ENDED_TITLE, markLabel, type MaintenanceMark } from './maintenance.ts';

export interface Badge {
  class: string;
  label: string;
  title?: string;
  /** For an announced end: the page script turns the badge into "Discontinued" once this date is over. */
  ends?: string;
}

export function maintenanceBadge(mark: MaintenanceMark | undefined): Badge[] {
  if (!mark) return [];
  const title = {
    ended: ENDED_TITLE,
    ending: 'Its maker has announced the end',
    quiet: 'No newer update is known',
  }[mark.state];
  return [
    {
      class: mark.state === 'ended' ? 'tag-ended' : 'tag-stale',
      label: markLabel(mark),
      title,
      ...(mark.state === 'ending' && mark.date ? { ends: mark.date } : {}),
    },
  ];
}

export const toolBadges = (tool: {
  kind: 'service' | 'software';
  self_hostable: boolean;
  open: boolean;
  mark?: MaintenanceMark | undefined;
}): Badge[] => [
  { class: kindClass(tool), label: kindLabel(tool) },
  ...(tool.open ? [{ class: 'tag-open', label: 'Open source' }] : []),
  ...maintenanceBadge(tool.mark),
];
