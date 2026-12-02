//+------------------------------------------------------------------+
//|                                             ApexJournalSync.mq5   |
//|                        Copyright 2026, ApexJournal SaaS Platform |
//|        https://github.com/benisson-beep/ApexJournal-forexjournal |
//+------------------------------------------------------------------+
#property copyright "ApexJournal"
#property link      "https://github.com/benisson-beep/ApexJournal-forexjournal"
#property version   "1.01"
#property description "Automated Real-Time Trade Synchronizer for ApexJournal"
#property strict

//--- Input Parameters
input group "=== ApexJournal Connection Settings ==="
input string   InpApiKey      = "";                                      // Your account's sync API key (aj_live_...)
input string   InpWebhookUrl  = "http://localhost:3000/api/sync/trade";  // Webhook URL (use your HTTPS production domain)
input string   InpAccountId   = "";                                      // Optional label (the account is resolved from the API key)
input bool     InpSyncHistoryOnStart = true;                             // First run only: sync the configured history window
input int      InpLookbackDays = 14;                                     // Days of trade history to scan for unsent deals (default 14 days)
input int      InpBrokerUtcOffsetHours = 999;                            // Broker server GMT offset in hours (999 = auto-detect)

//--- Constants
#define AJ_RETRY_DELAY_SEC   30      // Pause after a failed send before trying again
#define AJ_HTTP_TIMEOUT_MS   5000

//--- Global Variables
ulong    LastProcessedDeal = 0;
datetime g_NextAttempt     = 0;

int GetLookbackSeconds()
{
   return MathMax(1, InpLookbackDays) * 86400;
}

//+------------------------------------------------------------------+
//| Persistence helpers (terminal global variables)                  |
//+------------------------------------------------------------------+
string PointerKey()
{
   return "AJ_LastDeal_" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN));
}

void SaveLastProcessedDeal()
{
   GlobalVariableSet(PointerKey(), (double)LastProcessedDeal);
}

void MarkDealProcessed(ulong deal_ticket)
{
   if(deal_ticket > LastProcessedDeal)
   {
      LastProcessedDeal = deal_ticket;
      SaveLastProcessedDeal();
   }
}

// Sets the pointer to the newest deal in the whole history so that old
// deals are never sent when "sync history on start" is disabled.
void BaselineToLatestDeal()
{
   ulong newest = 0;
   if(HistorySelect(0, TimeCurrent() + 60))
   {
      int total = HistoryDealsTotal();
      for(int i = 0; i < total; i++)
      {
         ulong t = HistoryDealGetTicket(i);
         if(t > newest) newest = t;
      }
   }
   LastProcessedDeal = newest;
   SaveLastProcessedDeal();
}

void LoadLastProcessedDeal()
{
   string key = PointerKey();
   if(GlobalVariableCheck(key))
   {
      LastProcessedDeal = (ulong)GlobalVariableGet(key);
      Print("[ApexJournal] Resuming after deal #", StringFormat("%I64u", LastProcessedDeal));
   }
   else if(InpSyncHistoryOnStart)
   {
      LastProcessedDeal = 0; // first run: configured history window will be sent
   }
   else
   {
      BaselineToLatestDeal(); // first run: only sync trades closed from now on
   }
}

//+------------------------------------------------------------------+
//| Helpers: JSON escaping and ISO-8601 time                         |
//+------------------------------------------------------------------+
string JsonEscape(const string text)
{
   string out = "";
   int len = StringLen(text);
   for(int i = 0; i < len; i++)
   {
      ushort ch = StringGetCharacter(text, i);
      switch(ch)
      {
         case '\\': out += "\\\\"; break;
         case '"':  out += "\\\""; break;
         case '\n': out += "\\n";  break;
         case '\r': out += "\\r";  break;
         case '\t': out += "\\t";  break;
         default:
            if(ch < 32) out += " ";
            else        out += ShortToString(ch);
      }
   }
   return out;
}

// Broker server time -> UTC offset in seconds
long GetServerUtcOffsetSeconds()
{
   if(InpBrokerUtcOffsetHours != 999)
      return (long)InpBrokerUtcOffsetHours * 3600;

   return (long)(MathRound((double)(TimeTradeServer() - TimeGMT()) / 60.0) * 60.0);
}

// Converts a broker-server datetime to "YYYY-MM-DDTHH:MM:SSZ" (UTC)
string ToIsoUtc(datetime server_time)
{
   datetime utc = (datetime)((long)server_time - GetServerUtcOffsetSeconds());
   MqlDateTime dt;
   TimeToStruct(utc, dt);
   return StringFormat("%04d-%02d-%02dT%02d:%02d:%02dZ",
                       dt.year, dt.mon, dt.day, dt.hour, dt.min, dt.sec);
}

string NumberOrNull(double value, int digits)
{
   if(value <= 0.0) return "null";
   return DoubleToString(value, digits);
}

bool IsClosingEntry(long entry)
{
   return (entry == DEAL_ENTRY_OUT || entry == DEAL_ENTRY_INOUT || entry == DEAL_ENTRY_OUT_BY);
}

//+------------------------------------------------------------------+
//| Reads the opening deal (DEAL_ENTRY_IN) of a position.            |
//| NOTE: this replaces the current history selection.               |
//+------------------------------------------------------------------+
bool LoadOpeningDeal(ulong position_id,
                     long     &open_type,
                     double   &open_price,
                     datetime &open_time,
                     double   &open_sl,
                     double   &open_tp,
                     string   &open_comment)
{
   if(!HistorySelectByPosition(position_id)) return false;

   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong d = HistoryDealGetTicket(i);
      if(d == 0) continue;
      if(HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_IN) continue;

      open_type    = HistoryDealGetInteger(d, DEAL_TYPE);
      open_price   = HistoryDealGetDouble(d, DEAL_PRICE);
      open_time    = (datetime)HistoryDealGetInteger(d, DEAL_TIME);
      open_sl      = HistoryDealGetDouble(d, DEAL_SL);
      open_tp      = HistoryDealGetDouble(d, DEAL_TP);
      open_comment = HistoryDealGetString(d, DEAL_COMMENT);
      return true;
   }
   return false;
}

//+------------------------------------------------------------------+
//| Expert initialization function                                   |
//+------------------------------------------------------------------+
int OnInit()
{
   Print("[ApexJournal] EA Initialized. Checking settings...");

   if(InpApiKey == "" || InpWebhookUrl == "")
   {
      Alert("[ApexJournal] ERROR: Please enter your API Key and Webhook URL in EA Inputs!");
      return(INIT_PARAMETERS_INCORRECT);
   }

   Print("[ApexJournal] Reminder: add the webhook URL to Tools > Options > Expert Advisors > Allow WebRequest for listed URL.");

   LoadLastProcessedDeal();

   // Catch up on anything not yet sent (never re-sends deals <= LastProcessedDeal)
   SyncRecentDeals(GetLookbackSeconds());

   EventSetTimer(5); // 5-second periodic check as safety net / retry loop
   Print("[ApexJournal] Real-time trade synchronization active.");
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization function                                 |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
   SaveLastProcessedDeal();
   Print("[ApexJournal] EA stopped.");
}

//+------------------------------------------------------------------+
//| Timer function for fallback synchronization and retries          |
//+------------------------------------------------------------------+
void OnTimer()
{
   SyncRecentDeals(GetLookbackSeconds());
}

//+------------------------------------------------------------------+
//| TradeTransaction function - Instant Real-Time Event Trigger      |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction& trans,
                        const MqlTradeRequest& request,
                        const MqlTradeResult& result)
{
   if(trans.type != TRADE_TRANSACTION_DEAL_ADD || trans.deal == 0) return;

   // If history is not ready yet, the 5-second timer will pick the deal up.
   if(!HistoryDealSelect(trans.deal)) return;

   long entry = HistoryDealGetInteger(trans.deal, DEAL_ENTRY);
   if(IsClosingEntry(entry))
   {
      // Send via the ordered pipeline so LastProcessedDeal never skips a failed deal
      SyncRecentDeals(GetLookbackSeconds());
   }
}

//+------------------------------------------------------------------+
//| Send a single closing Deal to ApexJournal via WebRequest.        |
//| Returns true when the deal is done (sent, or permanently         |
//| rejected and skipped), false when it must be retried later.      |
//+------------------------------------------------------------------+
bool SendDealToApexJournal(ulong deal_ticket)
{
   if(deal_ticket <= LastProcessedDeal) return true; // Already processed

   if(!HistoryDealSelect(deal_ticket))
   {
      Print("[ApexJournal] Could not select deal #", StringFormat("%I64u", deal_ticket), ", will retry.");
      return false;
   }

   // --- Read everything we need from the CLOSING deal first ---------
   string   symbol          = HistoryDealGetString(deal_ticket, DEAL_SYMBOL);
   long     close_deal_type = HistoryDealGetInteger(deal_ticket, DEAL_TYPE);
   double   volume          = HistoryDealGetDouble(deal_ticket, DEAL_VOLUME);
   double   close_price     = HistoryDealGetDouble(deal_ticket, DEAL_PRICE);
   double   commission      = HistoryDealGetDouble(deal_ticket, DEAL_COMMISSION);
   double   swap            = HistoryDealGetDouble(deal_ticket, DEAL_SWAP);
   double   profit          = HistoryDealGetDouble(deal_ticket, DEAL_PROFIT);
   datetime close_time      = (datetime)HistoryDealGetInteger(deal_ticket, DEAL_TIME);
   ulong    position_id     = (ulong)HistoryDealGetInteger(deal_ticket, DEAL_POSITION_ID);
   string   close_comment   = HistoryDealGetString(deal_ticket, DEAL_COMMENT);
   double   close_sl        = HistoryDealGetDouble(deal_ticket, DEAL_SL);
   double   close_tp        = HistoryDealGetDouble(deal_ticket, DEAL_TP);

   // Only sync Buy and Sell deals (skip balance, credit, etc.)
   if(close_deal_type != DEAL_TYPE_BUY && close_deal_type != DEAL_TYPE_SELL)
   {
      MarkDealProcessed(deal_ticket);
      return true;
   }

   // --- Read the OPENING deal (direction, entry price, SL/TP) -------
   long     open_deal_type = -1;
   double   open_price     = close_price; // fallback
   datetime open_time      = close_time;  // fallback
   double   open_sl        = 0.0;
   double   open_tp        = 0.0;
   string   open_comment   = "";

   bool found_open = LoadOpeningDeal(position_id, open_deal_type, open_price,
                                     open_time, open_sl, open_tp, open_comment);

   // Position direction = type of the OPENING deal.
   // Fallback: a closing SELL deal closes a BUY position and vice versa.
   string direction;
   if(found_open)
      direction = (open_deal_type == DEAL_TYPE_BUY ? "BUY" : "SELL");
   else
      direction = (close_deal_type == DEAL_TYPE_SELL ? "BUY" : "SELL");

   double sl = (open_sl > 0.0 ? open_sl : close_sl);
   double tp = (open_tp > 0.0 ? open_tp : close_tp);

   // The opening comment is the trader's / EA's own tag; the closing comment
   // is usually an automatic "[sl 1.0800]" / "[tp 1.0900]" note from the broker.
   string comment = (found_open ? open_comment : close_comment);

   // --- Build JSON payload ------------------------------------------
   string json = "{";
   json += "\"ticket\":\""      + StringFormat("%I64u", deal_ticket) + "\",";
   json += "\"account_id\":\""  + JsonEscape(InpAccountId) + "\",";
   json += "\"symbol\":\""      + JsonEscape(symbol) + "\",";
   json += "\"type\":\""        + direction + "\",";
   json += "\"lots\":"          + DoubleToString(volume, 3) + ",";
   json += "\"open_price\":"    + DoubleToString(open_price, 5) + ",";
   json += "\"close_price\":"   + DoubleToString(close_price, 5) + ",";
   json += "\"sl\":"            + NumberOrNull(sl, 5) + ",";
   json += "\"tp\":"            + NumberOrNull(tp, 5) + ",";
   json += "\"commission\":"    + DoubleToString(commission, 2) + ",";
   json += "\"swap\":"          + DoubleToString(swap, 2) + ",";
   json += "\"profit\":"        + DoubleToString(profit, 2) + ",";
   json += "\"open_time\":\""   + ToIsoUtc(open_time) + "\",";
   json += "\"close_time\":\""  + ToIsoUtc(close_time) + "\",";
   json += "\"comment\":\""     + JsonEscape(comment) + "\"";
   json += "}";

   // --- Prepare HTTP POST WebRequest --------------------------------
   char   post_data[];
   char   result[];
   string result_headers;
   StringToCharArray(json, post_data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(post_data, ArraySize(post_data) - 1); // remove null terminator

   string headers = "Content-Type: application/json\r\nx-api-key: " + InpApiKey + "\r\n";

   ResetLastError();
   int res = WebRequest("POST", InpWebhookUrl, headers, AJ_HTTP_TIMEOUT_MS,
                        post_data, result, result_headers);

   if(res == 200 || res == 201)
   {
      Print("[ApexJournal] Deal #", StringFormat("%I64u", deal_ticket), " synced successfully to journal!");
      MarkDealProcessed(deal_ticket);
      return true;
   }

   if(res == 400)
   {
      // Payload rejected by the server: retrying cannot fix it, so skip it
      // instead of blocking every deal that comes after it.
      Print("[ApexJournal] Deal #", StringFormat("%I64u", deal_ticket),
            " rejected (HTTP 400), skipping. Server said: ", CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8));
      MarkDealProcessed(deal_ticket);
      return true;
   }

   if(res == 401)
      Print("[ApexJournal] HTTP 401: invalid API key, or sync is disabled for this account. Will retry.");
   else if(res == -1)
      Print("[ApexJournal] WebRequest failed. Error: ", GetLastError(),
            " (4060 = URL not in the allowed list: Tools > Options > Expert Advisors).");
   else
      Print("[ApexJournal] Error sending deal #", StringFormat("%I64u", deal_ticket), ". HTTP code: ", res, ". Will retry.");

   return false;
}

//+------------------------------------------------------------------+
//| Scan and synchronize closed deals within the past N seconds.     |
//| Tickets are collected FIRST, because SendDealToApexJournal calls |
//| HistorySelectByPosition, which replaces the history selection.   |
//+------------------------------------------------------------------+
void SyncRecentDeals(int seconds_back)
{
   if(TimeLocal() < g_NextAttempt) return; // backing off after a failure

   datetime to_time   = TimeCurrent() + 60;
   datetime from_time = TimeCurrent() - seconds_back;

   if(!HistorySelect(from_time, to_time)) return;

   // 1) Collect matching tickets into an array
   ulong tickets[];
   int   count = 0;
   int   deals_total = HistoryDealsTotal();

   for(int i = 0; i < deals_total; i++)
   {
      ulong deal_ticket = HistoryDealGetTicket(i);
      if(deal_ticket == 0 || deal_ticket <= LastProcessedDeal) continue;

      long entry = HistoryDealGetInteger(deal_ticket, DEAL_ENTRY);
      if(!IsClosingEntry(entry)) continue;

      long deal_type = HistoryDealGetInteger(deal_ticket, DEAL_TYPE);
      if(deal_type != DEAL_TYPE_BUY && deal_type != DEAL_TYPE_SELL) continue;

      ArrayResize(tickets, count + 1);
      tickets[count] = deal_ticket;
      count++;
   }

   if(count == 0) return;

   // 2) Send oldest first. Stop at the first failure so LastProcessedDeal
   //    never jumps past a deal that still needs to be sent.
   ArraySort(tickets);

   for(int j = 0; j < count; j++)
   {
      if(!SendDealToApexJournal(tickets[j]))
      {
         g_NextAttempt = TimeLocal() + AJ_RETRY_DELAY_SEC;
         break;
      }
   }
}