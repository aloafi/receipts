import { route } from '@/lib/db';
import { loadAll } from '@/lib/load';

export const GET = route(loadAll);
