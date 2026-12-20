import 'server-only';

export interface MetaApiDeal {
  id?: string | number;
  ticket?: string | number;
  positionId?: string | number;
  position_id?: string | number;
  symbol?: string;
  type?: string;
  entryType?: string;
  entry_type?: string;
  price?: string | number;
  volume?: string | number;
  profit?: string | number;
  commission?: string | number;
  swap?: string | number;
  time?: string | number;
  closeTime?: string | number;
  close_time?: string | number;
  openTime?: string | number;
  open_time?: string | number;
  sl?: string | number;
  stopLoss?: string | number;
  stop_loss?: string | number;
  tp?: string | number;
  takeProfit?: string | number;
  take_profit?: string | number;
  comment?: string;
  [key: string]: unknown;
}

export interface NormalizedMetaApiDeal {
  account_id: string;
  ticket: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entry_price: number;
  exit_price: number;
  lot_size: number;
  pnl: number;
  commission: number;
  swap: number;
  open_time: string;
  close_time: string;
  sl: number | null;
  tp: number | null;
  notes: string;
}

const PROVISIONING_BASE_URL =
  'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai';
const DEFAULT_REGION = 'vint-hill';

const assertServerContext = () => {
  if (typeof window !== 'undefined') {
    throw new Error('MetaApi client can only be used in a server context.');
  }
};

const getMetaApiToken = (): string => {
  assertServerContext();
  const token = process.env.METAAPI_TOKEN?.trim();
  if (!token) {
    throw new Error(
      'MetaApi is not configured. Set the METAAPI_TOKEN environment variable.'
    );
  }
  return token;
};

const getRegionalBaseUrl = (region?: string): string =>
  `https://mt-client-api-v1.${region?.trim() || DEFAULT_REGION}.agiliumtrade.ai`;

const metaApiHeaders = (token: string): HeadersInit => ({
  'auth-token': token,
  'Content-Type': 'application/json',
});

const getErrorMessage = (operation: string, response: Response): string =>
  `MetaApi ${operation} failed with HTTP ${response.status}.`;

const parseJson = async <T>(response: Response): Promise<T> => {
  const body = await response.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    throw new Error('MetaApi returned an invalid JSON response.');
  }
  return body as T;
};

const metaApiRequest = async <T>(
  url: string,
  operation: string,
  init: RequestInit = {}
): Promise<T> => {
  const token = getMetaApiToken();
  const response = await fetch(url, {
    ...init,
    headers: {
      ...metaApiHeaders(token),
      ...(init.headers || {}),
    },
  });

  if (!response.ok) {
    throw new Error(getErrorMessage(operation, response));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return parseJson<T>(response);
};

const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const validIsoTime = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string' && typeof value !== 'number') return fallback;
  const date =
    typeof value === 'number'
      ? new Date(value < 100000000000 ? value * 1000 : value)
      : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
};

export interface CreateMetaApiAccountParams {
  name: string;
  login: string;
  password: string;
  server: string;
  platform?: 'mt5' | 'mt4';
}

export const createMetaApiAccount = async (
  params: CreateMetaApiAccountParams
): Promise<{
  metaapiAccountId: string;
  state: string;
  region: string;
}> => {
  assertServerContext();
  const platform = params.platform || 'mt5';
  const body = {
    name: params.name,
    login: params.login,
    password: params.password,
    server: params.server,
    platform,
    type: 'cloud-g2',
    magic: 0,
    manualTrades: true,
  };

  const account = await metaApiRequest<Record<string, unknown>>(
    `${PROVISIONING_BASE_URL}/users/current/accounts`,
    'account provisioning',
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  const metaapiAccountId = String(account.id || account._id || '');
  if (!metaapiAccountId) {
    throw new Error('MetaApi account provisioning returned no account ID.');
  }

  return {
    metaapiAccountId,
    state: typeof account.state === 'string' ? account.state : 'UNDEPLOYED',
    region:
      typeof account.region === 'string' && account.region.trim() !== ''
        ? account.region
        : DEFAULT_REGION,
  };
};

export const getMetaApiAccount = async (
  metaapiAccountId: string
): Promise<{
  id: string;
  state: string;
  connectionStatus: string;
  region: string;
}> => {
  const account = await metaApiRequest<Record<string, unknown>>(
    `${PROVISIONING_BASE_URL}/users/current/accounts/${encodeURIComponent(metaapiAccountId)}`,
    'account lookup',
    { method: 'GET' }
  );

  return {
    id: String(account.id || account._id || metaapiAccountId),
    state: typeof account.state === 'string' ? account.state : 'UNDEPLOYED',
    connectionStatus:
      typeof account.connectionStatus === 'string'
        ? account.connectionStatus
        : typeof account.connection_status === 'string'
          ? account.connection_status
          : 'DISCONNECTED',
    region:
      typeof account.region === 'string' && account.region.trim() !== ''
        ? account.region
        : DEFAULT_REGION,
  };
};

export const deployMetaApiAccount = async (
  metaapiAccountId: string
): Promise<unknown> =>
  metaApiRequest(
    `${PROVISIONING_BASE_URL}/users/current/accounts/${encodeURIComponent(metaapiAccountId)}/deploy`,
    'account deployment',
    { method: 'POST' }
  );

export const undeployMetaApiAccount = async (
  metaapiAccountId: string
): Promise<unknown> =>
  metaApiRequest(
    `${PROVISIONING_BASE_URL}/users/current/accounts/${encodeURIComponent(metaapiAccountId)}/undeploy`,
    'account undeployment',
    { method: 'POST' }
  );

export const deleteMetaApiAccount = async (
  metaapiAccountId: string
): Promise<void> => {
  await metaApiRequest(
    `${PROVISIONING_BASE_URL}/users/current/accounts/${encodeURIComponent(metaapiAccountId)}`,
    'account deletion',
    { method: 'DELETE' }
  );
};

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export const waitForMetaApiConnected = async (
  metaapiAccountId: string,
  timeoutMs = 45000
): Promise<void> => {
  const startedAt = Date.now();

  while (true) {
    const account = await getMetaApiAccount(metaapiAccountId);
    if (account.state === 'DEPLOYED' && account.connectionStatus === 'CONNECTED') {
      return;
    }

    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (remainingMs <= 0) {
      break;
    }
    await delay(Math.min(3000, remainingMs));
  }

  throw new Error(
    `Timed out waiting for MetaApi account ${metaapiAccountId} to become connected.`
  );
};

export const fetchMetaApiDeals = async (
  metaapiAccountId: string,
  region = DEFAULT_REGION,
  startTimeIso: string,
  endTimeIso: string
): Promise<MetaApiDeal[]> =>
  metaApiRequest<MetaApiDeal[]>(
    `${getRegionalBaseUrl(region)}/users/current/accounts/${encodeURIComponent(metaapiAccountId)}/history-deals/time/${encodeURIComponent(startTimeIso)}/${encodeURIComponent(endTimeIso)}`,
    'historical deal fetch',
    { method: 'GET' }
  );

export const normalizeMetaApiDeals = (
  deals: MetaApiDeal[],
  accountId: string
): NormalizedMetaApiDeal[] => {
  const entryDeals = new Map<string, MetaApiDeal>();

  for (const deal of deals) {
    const entryType = String(deal.entryType || deal.entry_type || '').toUpperCase();
    const positionId = String(deal.positionId || deal.position_id || '');
    if (entryType === 'DEAL_ENTRY_IN' && positionId) {
      entryDeals.set(positionId, deal);
    }
  }

  const normalized: NormalizedMetaApiDeal[] = [];
  const fallbackTime = new Date(0).toISOString();

  for (const deal of deals) {
    const entryType = String(deal.entryType || deal.entry_type || '').toUpperCase();
    const dealType = String(deal.type || '').toUpperCase();
    if (
      (entryType !== 'DEAL_ENTRY_OUT' && entryType !== 'DEAL_ENTRY_INOUT') ||
      (dealType !== 'DEAL_TYPE_BUY' && dealType !== 'DEAL_TYPE_SELL')
    ) {
      continue;
    }

    const positionId = String(deal.positionId || deal.position_id || '');
    const entryDeal = positionId ? entryDeals.get(positionId) : undefined;
    const direction: 'LONG' | 'SHORT' =
      dealType === 'DEAL_TYPE_SELL' ? 'LONG' : 'SHORT';

    const closeTime = validIsoTime(
      deal.time ?? deal.closeTime ?? deal.close_time,
      fallbackTime
    );
    const openTime = validIsoTime(
      entryDeal?.time ??
        entryDeal?.openTime ??
        entryDeal?.open_time ??
        entryDeal?.closeTime ??
        entryDeal?.close_time,
      closeTime
    );
    const entryPrice = toNumber(entryDeal?.price);
    const exitPrice = toNumber(deal.price);
    const commission = toNumber(deal.commission);
    const swap = toNumber(deal.swap);
    const profit = toNumber(deal.profit);
    const ticket = String(deal.ticket || deal.id || positionId || '');
    const slValue =
      entryDeal?.sl ??
      entryDeal?.stopLoss ??
      entryDeal?.stop_loss;
    const tpValue =
      entryDeal?.tp ??
      entryDeal?.takeProfit ??
      entryDeal?.take_profit;
    const parsedSl = slValue != null ? toNumber(slValue) : 0;
    const parsedTp = tpValue != null ? toNumber(tpValue) : 0;
    const lotSize = toNumber(deal.volume) || toNumber(entryDeal?.volume);

    normalized.push({
      account_id: accountId,
      ticket,
      symbol: String(deal.symbol || '').toUpperCase(),
      direction,
      entry_price: entryPrice,
      exit_price: exitPrice,
      lot_size: lotSize,
      pnl: profit + commission + swap,
      commission,
      swap,
      open_time: openTime,
      close_time: closeTime,
      sl: parsedSl > 0 ? parsedSl : null,
      tp: parsedTp > 0 ? parsedTp : null,
      notes: typeof deal.comment === 'string' ? deal.comment : '',
    });
  }

  return normalized;
};
