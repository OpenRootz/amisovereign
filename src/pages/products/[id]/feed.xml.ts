// Atom feed of the changes to one tool's record, its operator and owners (src/lib/feeds.ts).
import type { APIRoute } from 'astro';
import { atomResponse, toolFeedOf } from '../../../lib/feeds.ts';
import type { ProductView } from '../../../lib/types.ts';
import { allViews } from '../../../lib/views.ts';

export const getStaticPaths = () =>
  Object.values(allViews()).map((view) => ({ params: { id: view.product.id }, props: { view } }));

export const GET: APIRoute = ({ props }) => atomResponse(toolFeedOf(props.view as ProductView));
