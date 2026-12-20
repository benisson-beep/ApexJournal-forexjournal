import { NextResponse } from 'next/server';
import {
  deployMetaApiAccount,
  fetchMetaApiDeals,
  normalizeMetaApiDeals,
  undeployMetaApiAccount,
  waitForMetaApiConnected,
} from '../../../../lib/metaapi';
import {
  authenticateMetaApiRequest,
  getOwnedMetaApiAccount,
  ingestMetaApiDeals,
  metaApiUnavailableResponse,
  parseLookbackDays,
  readJsonObject,
  updateOwnedMetaApiAccount,
} from '../../../../lib/metaapi-route';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { context, response } = await authenticateMetaApiRequest(request);
  if (response) return response;
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const unavailable = metaApiUnavailableResponse();
  if (unavailable) return unavailable;

  const body = await readJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: 'Body must be a JSON object.' }, { status: 400 });
  }

  const accountId = body.accountId;
  const lookbackDays = parseLookbackDays(body.lookbackDays);
  if (
    typeof accountId !== 'string' ||
    !accountId.trim() ||
    lookbackDays === null
  ) {
    return NextResponse.json({ error: 'Invalid MetaApi sync request.' }, { status: 400 });
  }

  const owned = await getOwnedMetaApiAccount(context, accountId.trim());
  if (owned.response) return owned.response;
  if (!owned.account) {
    return NextResponse.json(
      { error: 'The requested account is not owned by this user.' },
      { status: 403 }
    );
  }

  const metaapiAccountId = owned.account.metaapi_account_id;
  const metaapiRegion = owned.account.metaapi_region;
  if (!metaapiAccountId || !metaapiRegion || !owned.account.sync_api_key) {
    return NextResponse.json(
      { error: 'This account is not connected for MetaApi synchronization.' },
      { status: 409 }
    );
  }

  let failure: string | null = null;
  let syncedCount = 0;
  let skippedCount = 0;
  let lastSyncedAt: string | null = null;

  try {
    await updateOwnedMetaApiAccount(context, owned.account.id, {
      metaapi_state: 'SYNCING',
      sync_error: null,
    });

    await deployMetaApiAccount(metaapiAccountId);
    await waitForMetaApiConnected(metaapiAccountId);

    const endTime = new Date();
    const previousSync = owned.account.last_synced_at
      ? new Date(owned.account.last_synced_at)
      : null;
    const startTime =
      previousSync && !Number.isNaN(previousSync.getTime())
        ? new Date(previousSync.getTime() - 15 * 60 * 1000)
        : new Date(endTime.getTime() - lookbackDays * 86400000);

    const deals = await fetchMetaApiDeals(
      metaapiAccountId,
      metaapiRegion,
      startTime.toISOString(),
      endTime.toISOString()
    );
    const normalized = normalizeMetaApiDeals(deals, owned.account.id);
    syncedCount = await ingestMetaApiDeals(context, owned.account, normalized);
    skippedCount = deals.length - syncedCount;
    lastSyncedAt = endTime.toISOString();
  } catch {
    failure = 'MetaApi synchronization failed.';
  } finally {
    try {
      await undeployMetaApiAccount(metaapiAccountId);
    } catch {
      failure = failure || 'Unable to undeploy the MetaApi account.';
    }

    const update: Record<string, unknown> = {
      metaapi_state: failure ? 'ERROR' : 'UNDEPLOYED',
      sync_error: failure,
    };
    if (!failure && lastSyncedAt) update.last_synced_at = lastSyncedAt;

    try {
      await updateOwnedMetaApiAccount(context, owned.account.id, update);
    } catch {
      failure = failure || 'Unable to save MetaApi synchronization status.';
    }
  }

  if (failure) {
    return NextResponse.json({ error: failure }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    syncedCount,
    skippedCount,
    lastSyncedAt,
  });
}
