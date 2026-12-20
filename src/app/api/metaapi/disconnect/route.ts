import { NextResponse } from 'next/server';
import {
  deleteMetaApiAccount,
  getMetaApiAccount,
  undeployMetaApiAccount,
} from '../../../../lib/metaapi';
import {
  authenticateMetaApiRequest,
  getOwnedMetaApiAccount,
  isRecord,
  metaApiUnavailableResponse,
  readJsonObject,
  updateOwnedMetaApiAccount,
} from '../../../../lib/metaapi-route';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request) {
  const { context, response } = await authenticateMetaApiRequest(request);
  if (response) return response;
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const unavailable = metaApiUnavailableResponse();
  if (unavailable) return unavailable;

  const url = new URL(request.url);
  let accountId: unknown = url.searchParams.get('accountId');
  if (!accountId) {
    const body = await readJsonObject(request);
    accountId = isRecord(body) ? body.accountId : null;
  }

  if (typeof accountId !== 'string' || !accountId.trim()) {
    return NextResponse.json(
      { error: 'accountId is required in the body or query string.' },
      { status: 400 }
    );
  }

  const owned = await getOwnedMetaApiAccount(context, accountId.trim());
  if (owned.response) return owned.response;
  if (!owned.account) {
    return NextResponse.json(
      { error: 'The requested account is not owned by this user.' },
      { status: 403 }
    );
  }

  try {
    const metaapiAccountId = owned.account.metaapi_account_id;
    if (metaapiAccountId) {
      const metaapiAccount = await getMetaApiAccount(metaapiAccountId);
      if (metaapiAccount.state !== 'UNDEPLOYED') {
        await undeployMetaApiAccount(metaapiAccountId);
      }
      await deleteMetaApiAccount(metaapiAccountId);
    }

    await updateOwnedMetaApiAccount(context, owned.account.id, {
      sync_provider: 'manual',
      metaapi_account_id: null,
      metaapi_region: null,
      metaapi_state: 'UNDEPLOYED',
      sync_error: null,
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to disconnect the MetaApi account.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
