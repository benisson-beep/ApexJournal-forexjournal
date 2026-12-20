import { NextResponse } from 'next/server';
import {
  createMetaApiAccount,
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

  const { accountId, login, password, server, platform } = body;
  const lookbackDays = parseLookbackDays(body.lookbackDays);
  if (
    typeof accountId !== 'string' ||
    !accountId.trim() ||
    typeof login !== 'string' ||
    !login.trim() ||
    typeof password !== 'string' ||
    !password.trim() ||
    typeof server !== 'string' ||
    !server.trim() ||
    (platform !== undefined && platform !== 'mt5' && platform !== 'mt4') ||
    lookbackDays === null
  ) {
    return NextResponse.json({ error: 'Invalid MetaApi connection details.' }, { status: 400 });
  }

  const owned = await getOwnedMetaApiAccount(context, accountId.trim());
  if (owned.response) return owned.response;
  if (!owned.account) {
    return NextResponse.json(
      { error: 'The requested account is not owned by this user.' },
      { status: 403 }
    );
  }
  if (owned.account.metaapi_account_id) {
    return NextResponse.json(
      { error: 'This account is already connected to MetaApi.' },
      { status: 409 }
    );
  }

  let metaapiAccountId: string | undefined;
  let metaapiRegion: string | undefined;
  let failure: string | null = null;
  let syncedCount = 0;
  let skippedCount = 0;
  let lastSyncedAt: string | null = null;

  try {
    const provisioned = await createMetaApiAccount({
      name: `ApexJournal ${owned.account.id}`,
      login,
      password,
      server,
      platform: platform === 'mt4' ? 'mt4' : 'mt5',
    });
    metaapiAccountId = provisioned.metaapiAccountId;
    metaapiRegion = provisioned.region;

    await updateOwnedMetaApiAccount(context, owned.account.id, {
      sync_provider: 'metaapi',
      metaapi_account_id: metaapiAccountId,
      metaapi_region: metaapiRegion,
      metaapi_state: 'DEPLOYING',
      sync_error: null,
    });

    await deployMetaApiAccount(metaapiAccountId);
    await waitForMetaApiConnected(metaapiAccountId);
    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - lookbackDays * 86400000);
    const deals = await fetchMetaApiDeals(
      metaapiAccountId,
      metaapiRegion,
      startTime.toISOString(),
      endTime.toISOString()
    );
    const normalized = normalizeMetaApiDeals(deals, owned.account.id);
    syncedCount = await ingestMetaApiDeals(context, owned.account, normalized);
    skippedCount = deals.length - syncedCount;
  } catch {
    failure = 'MetaApi connection or initial synchronization failed.';
  } finally {
    if (metaapiAccountId) {
      try {
        await undeployMetaApiAccount(metaapiAccountId);
      } catch {
        failure = failure || 'Unable to undeploy the MetaApi account.';
      }
    }

    const update: Record<string, unknown> = {
      metaapi_state: failure ? 'ERROR' : 'UNDEPLOYED',
      sync_error: failure,
    };
    if (metaapiAccountId) {
      update.sync_provider = 'metaapi';
      update.metaapi_account_id = metaapiAccountId;
      update.metaapi_region = metaapiRegion;
    }
    if (!failure) {
      lastSyncedAt = new Date().toISOString();
      update.last_synced_at = lastSyncedAt;
    }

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
