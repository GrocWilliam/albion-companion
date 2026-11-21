import { db } from '$lib/server/db';
import { getConstantsVersion } from '$lib/server/shell/constants';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ constantsVersion: await getConstantsVersion(db) });
