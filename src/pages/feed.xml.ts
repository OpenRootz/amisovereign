// Atom feed of all changes to the directory (src/lib/feeds.ts).
import type { APIRoute } from 'astro';
import { atomResponse, siteFeed } from '../lib/feeds.ts';

export const GET: APIRoute = () => atomResponse(siteFeed());
