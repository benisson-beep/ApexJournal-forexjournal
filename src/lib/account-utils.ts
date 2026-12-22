import {
  AccountStage,
  AccountStatus,
  LegacyAccountStatus,
  TradingAccount,
} from '../types/trade';

export function normalizeAccountStatus(
  status?: AccountStatus | LegacyAccountStatus | string
): AccountStatus {
  switch (status?.toLowerCase()) {
    case 'passed':
      return 'passed';
    case 'breached':
      return 'breached';
    case 'archived':
      return 'archived';
    default:
      return 'active';
  }
}

export function getAccountStage(account: TradingAccount): AccountStage {
  return normalizeAccountStage(account.stage, account.accountType, account.phase);
}

export function normalizeAccountStage(
  stage?: string,
  accountType?: TradingAccount['accountType'],
  phaseValue?: string
): AccountStage {
  if (
    stage === 'evaluation_1' ||
    stage === 'evaluation_2' ||
    stage === 'funded' ||
    stage === 'personal' ||
    stage === 'demo'
  ) return stage;

  const phase = (phaseValue || '').toLowerCase();
  if (accountType === 'PROP_FUNDED' || phase.includes('funded') || phase === 'master') {
    return 'funded';
  }
  if (accountType === 'DEMO' || phase === 'demo') return 'demo';
  if (accountType === 'LIVE_BROKER' || phase === 'live') return 'personal';
  if (phase.includes('2')) return 'evaluation_2';
  if (accountType === 'PROP_CHALLENGE' || phase.includes('1')) return 'evaluation_1';
  return 'personal';
}

export function getAccountFirm(account: TradingAccount): string {
  return account.firm?.trim() || account.broker?.trim() || 'Other';
}

export function getAccountStageLabel(stage: AccountStage): string {
  switch (stage) {
    case 'evaluation_1':
      return 'Phase 1';
    case 'evaluation_2':
      return 'Phase 2';
    case 'funded':
      return 'Funded';
    case 'personal':
      return 'Personal';
    case 'demo':
      return 'Demo';
  }
}

export function getLegacyAccountCategory(stage: AccountStage) {
  switch (stage) {
    case 'evaluation_1':
    case 'evaluation_2':
      return 'PROP_CHALLENGE' as const;
    case 'funded':
      return 'PROP_FUNDED' as const;
    case 'personal':
      return 'LIVE_BROKER' as const;
    case 'demo':
      return 'DEMO' as const;
  }
}

export function getLegacyAccountPhase(stage: AccountStage): string {
  switch (stage) {
    case 'evaluation_1':
      return 'Phase 1';
    case 'evaluation_2':
      return 'Phase 2';
    case 'funded':
      return 'Master / Funded';
    case 'personal':
      return 'Live';
    case 'demo':
      return 'Demo';
  }
}
