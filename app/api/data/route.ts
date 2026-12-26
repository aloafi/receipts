import { my, route } from '@/lib/db';
export const GET = route(async () => my('rcpt_all'));
