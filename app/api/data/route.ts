import { route } from '@/lib/db';
import { loadAll } from '@/lib/load';

export const GET = route(async () => ({ ...(await loadAll()), build: process.env.BUILD }));
