// Atom feed of the changes to the tools one law can reach (src/lib/feeds.ts).
import type { APIRoute } from 'astro';
import { atomResponse, lawFeedOf } from '../../../lib/feeds.ts';
import { loadDataset } from '../../../lib/load.ts';
import type { Law } from '../../../lib/types.ts';

export const getStaticPaths = () =>
  Object.values(loadDataset().laws).map((law) => ({ params: { id: law.id }, props: { law } }));

export const GET: APIRoute = ({ props }) => atomResponse(lawFeedOf(props.law as Law));
