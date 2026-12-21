import { Direction, SessionType, Trade } from '../../types/trade';
import { calculatePips, calculateRMultiple } from '../forex-math';

type Column =
  | 'action'
  | 'ticket'
  | 'volume'
  | 'symbol'
  | 'openTime'
  | 'closeTime'
  | 'profit'
  | 'commission'
  | 'swap'
  | 'averageBuyPrice'
  | 'averageSellPrice';

type Columns = Partial<Record<Column, number>>;

const HEADER_ALIASES: Record<Column, string[]> = {
  action: ['action', 'direction', 'type'],
  ticket: ['poste', 'position', 'ticket', 'positionid'],
  volume: ['volume', 'size', 'lots'],
  symbol: ['symbole', 'symbol', 'instrument'],
  openTime: ['datedouverture', 'dateouverture', 'opendate', 'opentime', 'openingdate', 'openingtime'],
  closeTime: ['datedecloture', 'datecloture', 'closedate', 'closetime', 'closingdate', 'closingtime'],
  profit: ['benefice', 'profit', 'pnl'],
  commission: ['commission', 'commissions'],
  swap: ['echanger', 'swap', 'rollover'],
  averageBuyPrice: ['prixmoyenalachat', 'averagebuyprice', 'avgbuyprice'],
  averageSellPrice: ['prixmoyendevente', 'averagesellprice', 'avgsellprice'],
};

const DEFAULT_COLUMNS: Record<Column, number> = {
  action: 0,
  ticket: 1,
  volume: 2,
  symbol: 3,
  openTime: 4,
  closeTime: 5,
  profit: 6,
  commission: 7,
  swap: 8,
  averageBuyPrice: 9,
  averageSellPrice: 10,
};

function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function splitRow(line: string): string[] {
  return (line.includes('\t') ? line.split('\t') : line.trim().split(/ {2,}/))
    .map((cell) => cell.trim());
}

function findHeaderColumns(cells: string[]): Columns | null {
  const columns: Columns = {};
  cells.forEach((cell, index) => {
    const header = normalizeHeader(cell);
    (Object.keys(HEADER_ALIASES) as Column[]).forEach((column) => {
      if (HEADER_ALIASES[column].includes(header)) {
        columns[column] = index;
      }
    });
  });

  return columns.action !== undefined &&
    columns.volume !== undefined &&
    columns.symbol !== undefined &&
    (columns.openTime !== undefined || columns.closeTime !== undefined)
    ? columns
    : null;
}

function parseAmount(value: string): number | null {
  const cleaned = value.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDate(value: string): Date | null {
  const match = value.trim().match(
    /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})[ T](\d{1,2}):(\d{2}):(\d{2})$/
  );
  if (!match) return null;

  const [, dayText, monthText, yearText, hourText, minuteText, secondText] = match;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  return date;
}

function determineSession(date: Date): SessionType {
  const hour = date.getUTCHours();
  if (hour >= 7 && hour < 12) return 'London';
  if (hour >= 12 && hour < 16) return 'Overlap';
  if (hour >= 16 && hour < 21) return 'New York';
  return 'Asian';
}

function getCell(cells: string[], columns: Columns, column: Column): string {
  const index = columns[column];
  return index === undefined ? '' : (cells[index] || '').trim();
}

function isActionToken(value: string): boolean {
  const action = normalizeHeader(value);
  return action === 'acheter' || action === 'vendre' || action === 'buy' || action === 'sell';
}

export function parseEquityEdgePaste(
  pastedText: string,
  accountId: string
): { trades: Trade[]; errors: string[] } {
  let columns: Columns = DEFAULT_COLUMNS;
  const trades: Trade[] = [];
  const errors: string[] = [];
  const lines = pastedText.split(/\r?\n/);

  const parseRecord = (cells: string[], lineNumber: number, recordColumns: Columns) => {
    const action = normalizeHeader(getCell(cells, recordColumns, 'action'));
    const direction: Direction | null =
      action === 'acheter' || action === 'buy'
        ? 'BUY'
        : action === 'vendre' || action === 'sell'
          ? 'SELL'
          : null;
    const ticket = getCell(cells, recordColumns, 'ticket');
    const symbol = getCell(cells, recordColumns, 'symbol').toUpperCase();
    const lotSize = parseAmount(getCell(cells, recordColumns, 'volume'));
    const openDate = parseDate(getCell(cells, recordColumns, 'openTime'));
    const closeDate = parseDate(getCell(cells, recordColumns, 'closeTime'));
    const grossPnl = parseAmount(getCell(cells, recordColumns, 'profit'));
    const commissionText = getCell(cells, recordColumns, 'commission');
    const swapText = getCell(cells, recordColumns, 'swap');
    const commission = commissionText ? parseAmount(commissionText) : 0;
    const swap = swapText ? parseAmount(swapText) : 0;
    const averageBuyPrice = parseAmount(getCell(cells, recordColumns, 'averageBuyPrice'));
    const averageSellPrice = parseAmount(getCell(cells, recordColumns, 'averageSellPrice'));

    const missing: string[] = [];
    if (!direction) missing.push('unsupported action');
    if (!ticket) missing.push('missing position ID');
    if (!symbol) missing.push('missing symbol');
    if (lotSize === null || lotSize <= 0) missing.push('invalid volume');
    if (!openDate) missing.push('invalid opening date');
    if (!closeDate) missing.push('invalid closing date');
    if (grossPnl === null) missing.push('invalid profit');
    if (commission === null) missing.push('invalid commission');
    if (swap === null) missing.push('invalid swap');
    if (averageBuyPrice === null || averageBuyPrice <= 0) missing.push('invalid average buy price');
    if (averageSellPrice === null || averageSellPrice <= 0) missing.push('invalid average sell price');

    if (
      missing.length > 0 ||
      direction === null ||
      !openDate ||
      !closeDate ||
      lotSize === null ||
      grossPnl === null ||
      commission === null ||
      swap === null ||
      averageBuyPrice === null ||
      averageSellPrice === null
    ) {
      errors.push(`Line ${lineNumber}: ${missing.join(', ')}.`);
      return;
    }

    const openPrice = direction === 'BUY' ? averageBuyPrice : averageSellPrice;
    const closePrice = direction === 'BUY' ? averageSellPrice : averageBuyPrice;
    const netPnl = Number((grossPnl + commission + swap).toFixed(2));
    trades.push({
      id: `tr-equity-edge-${accountId}-${ticket}`,
      ticket,
      accountId,
      symbol,
      direction,
      lotSize,
      openPrice,
      closePrice,
      pips: calculatePips(symbol, direction, openPrice, closePrice),
      grossPnl,
      commission,
      swap,
      netPnl,
      rMultiple: calculateRMultiple(direction, openPrice, closePrice),
      status: netPnl > 0 ? 'WIN' : netPnl < 0 ? 'LOSS' : 'BE',
      openTime: openDate.toISOString(),
      closeTime: closeDate.toISOString(),
      session: determineSession(closeDate),
      tags: [{ id: 'tag-equity-edge-import', name: 'Equity Edge Import', type: 'CUSTOM' }],
      notes: 'Imported from Equity Edge transaction history.',
    });
  };

  const hasTabularRows = lines.some((line) => {
    const [firstCell, ...remainingCells] = line.split('\t');
    return remainingCells.length > 0 && isActionToken(firstCell.trim());
  });
  const nonEmptyLines = lines
    .map((text, index) => ({ text: text.trim(), lineNumber: index + 1 }))
    .filter(({ text }) => text.length > 0);
  const hasVerticalRecords =
    !hasTabularRows &&
    nonEmptyLines.some(({ text }) => isActionToken(text) && splitRow(text).length === 1);

  if (hasVerticalRecords) {
    let index = 0;
    while (index < nonEmptyLines.length) {
      if (!isActionToken(nonEmptyLines[index].text)) {
        index += 1;
        continue;
      }

      const start = nonEmptyLines[index];
      const cells = [start.text];
      index += 1;
      while (
        cells.length < 11 &&
        index < nonEmptyLines.length &&
        !isActionToken(nonEmptyLines[index].text)
      ) {
        cells.push(nonEmptyLines[index].text);
        index += 1;
      }

      if (cells.length < 11) {
        errors.push(`Line ${start.lineNumber}: expected 11 trade fields, found ${cells.length}.`);
        continue;
      }

      parseRecord(cells, start.lineNumber, DEFAULT_COLUMNS);
      while (index < nonEmptyLines.length && !isActionToken(nonEmptyLines[index].text)) {
        index += 1;
      }
    }

    return { trades, errors };
  }

  lines.forEach((line, index) => {
    if (!line.trim()) return;

    const cells = splitRow(line);
    const detectedColumns = findHeaderColumns(cells);
    if (detectedColumns) {
      columns = detectedColumns;
      return;
    }
    parseRecord(cells, index + 1, columns);
  });

  return { trades, errors };
}
