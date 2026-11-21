import type { LayoutServerLoad } from './$types';
import { serverFrom } from '$lib/server/request';

export const load: LayoutServerLoad = ({ cookies }) => ({ server: serverFrom(cookies) });
