//+------------------------------------------------------------------+
//|                                             ApexJournalSync.mq4   |
//|                        Copyright 2026, ApexJournal SaaS Platform |
//|        https://github.com/benisson-beep/ApexJournal-forexjournal |
//+------------------------------------------------------------------+
#property copyright "ApexJournal"
#property link      "https://github.com/benisson-beep/ApexJournal-forexjournal"
#property version   "1.01"
#property description "Automated Real-Time Trade Synchronizer for MT4"
#property strict

//--- Input Parameters
input string InpApiKey               = "";                                      // Per-account sync API key (aj_live_...)
input string InpWebhookUrl           = "http://localhost:3000/api/sync/trade";  // Webhook URL (use your HTTPS production domain)
input string InpAccountId            = "";                                      // Optional account ID for the server guardrail
input bool   InpSyncHistoryOnStart   = true;                                    // First run only: sync recent closed trades
input int    InpLookbackDays         = 14;                                      // Days of trade history to scan
input int    InpBrokerUtcOffsetHours = 999;                                     // Broker GMT offset (999 = auto-detect)

//--- Constants
#define AJ_RETRY_DELAY_SEC  30
#define AJ_HTTP_TIMEOUT_MS  5000

//--- State
int      LastProcessedTicket = 0;
datetime g_NextAttempt       = 0;

int GetLookbackSeconds()
{
   return (int)MathMax(1, InpLookbackDays) * 86400;
}

string PointerKey()
{
   return "AJ_LastTicket_" + IntegerToString(AccountNumber());
}

void SaveLastProcessedTicket()
{
   GlobalVariableSet(PointerKey(), (double)LastProcessedTicket);
}

void MarkTicketProcessed(int ticket)
{
   if(ticket > LastProcessedTicket)
   {
      LastProcessedTicket = ticket;
      SaveLastProcessedTicket();
   }
}

void BaselineToLatestTicket()
{
   int newest = 0;
   int total = OrdersHistoryTotal();
   for(int i = 0; i < total; i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      int ticket = OrderTicket();
      if(ticket > newest) newest = ticket;
   }

   LastProcessedTicket = newest;
   SaveLastProcessedTicket();
}

void LoadLastProcessedTicket()
{
   string key = PointerKey();
   if(GlobalVariableCheck(key))
   {
      LastProcessedTicket = (int)GlobalVariableGet(key);
      Print("[ApexJournal] Resuming after ticket #", LastProcessedTicket);
   }
   else if(InpSyncHistoryOnStart)
   {
      LastProcessedTicket = 0;
   }
   else
   {
      BaselineToLatestTicket();
   }
}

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

int GetServerUtcOffsetSeconds()
{
   if(InpBrokerUtcOffsetHours != 999)
      return InpBrokerUtcOffsetHours * 3600;

   return (int)(MathRound((double)(TimeCurrent() - TimeGMT()) / 60.0) * 60.0);
}

string ToIsoUtc(datetime server_time)
{
   datetime utc = (datetime)(server_time - GetServerUtcOffsetSeconds());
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

int OnInit()
{
   Print("[ApexJournal] MT4 EA Initialized. Checking settings...");
   if(InpApiKey == "" || InpWebhookUrl == "")
   {
      Alert("[ApexJournal] ERROR: Please enter your API Key and Webhook URL in EA Inputs!");
      return(INIT_PARAMETERS_INCORRECT);
   }

   Print("[ApexJournal] Reminder: add the webhook URL to Tools > Options > Expert Advisors > Allow WebRequest for listed URL.");
   LoadLastProcessedTicket();
   SyncRecentOrders();
   EventSetTimer(5);
   Print("[ApexJournal] Real-time trade synchronization active.");
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   SaveLastProcessedTicket();
   Print("[ApexJournal] EA stopped.");
}

void OnTick()
{
   SyncRecentOrders();
}

void OnTimer()
{
   SyncRecentOrders();
}

bool SendOrderToApexJournal(int ticket)
{
   if(ticket <= LastProcessedTicket) return true;
   if(!OrderSelect(ticket, SELECT_BY_TICKET))
   {
      Print("[ApexJournal] Could not select order #", ticket, ", will retry.");
      return false;
   }

   int type = OrderType();
   if(type != OP_BUY && type != OP_SELL)
   {
      MarkTicketProcessed(ticket);
      return true;
   }

   int digits = (int)MarketInfo(OrderSymbol(), MODE_DIGITS);
   string json = "{";
   json += "\"ticket\":\""       + IntegerToString(ticket) + "\",";
   json += "\"account_id\":\""   + JsonEscape(InpAccountId) + "\",";
   json += "\"symbol\":\""       + JsonEscape(OrderSymbol()) + "\",";
   json += "\"type\":\""         + (type == OP_BUY ? "BUY" : "SELL") + "\",";
   json += "\"lots\":"           + DoubleToString(OrderLots(), 3) + ",";
   json += "\"open_price\":"     + DoubleToString(OrderOpenPrice(), digits) + ",";
   json += "\"close_price\":"    + DoubleToString(OrderClosePrice(), digits) + ",";
   json += "\"sl\":"             + NumberOrNull(OrderStopLoss(), digits) + ",";
   json += "\"tp\":"             + NumberOrNull(OrderTakeProfit(), digits) + ",";
   json += "\"commission\":"     + DoubleToString(OrderCommission(), 2) + ",";
   json += "\"swap\":"           + DoubleToString(OrderSwap(), 2) + ",";
   json += "\"profit\":"         + DoubleToString(OrderProfit(), 2) + ",";
   json += "\"open_time\":\""    + ToIsoUtc(OrderOpenTime()) + "\",";
   json += "\"close_time\":\""   + ToIsoUtc(OrderCloseTime()) + "\",";
   json += "\"comment\":\""      + JsonEscape(OrderComment()) + "\"";
   json += "}";

   char post_data[];
   char result[];
   string result_headers;
   StringToCharArray(json, post_data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(post_data, ArraySize(post_data) - 1);

   string headers = "Content-Type: application/json\r\nx-api-key: " + InpApiKey + "\r\n";
   ResetLastError();
   int res = WebRequest("POST", InpWebhookUrl, headers, AJ_HTTP_TIMEOUT_MS,
                        post_data, result, result_headers);

   if(res == 200 || res == 201)
   {
      Print("[ApexJournal] Order #", ticket, " synced successfully.");
      MarkTicketProcessed(ticket);
      return true;
   }

   if(res == 400)
   {
      Print("[ApexJournal] Order #", ticket,
            " rejected (HTTP 400), skipping. Server said: ",
            CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8));
      MarkTicketProcessed(ticket);
      return true;
   }

   if(res == 401)
      Print("[ApexJournal] HTTP 401: invalid API key or sync disabled. Will retry.");
   else if(res == -1)
      Print("[ApexJournal] WebRequest failed. Error: ", GetLastError(),
            " (4060 = URL not in the allowed list: Tools > Options > Expert Advisors).");
   else
      Print("[ApexJournal] Error sending order #", ticket, ". HTTP code: ", res, ". Will retry.");

   return false;
}

void SyncRecentOrders()
{
   if(TimeLocal() < g_NextAttempt) return;

   datetime cutoffTime = TimeCurrent() - GetLookbackSeconds();
   int tickets[];
   int count = 0;
   int history_total = OrdersHistoryTotal();

   for(int i = 0; i < history_total; i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      int type = OrderType();
      int ticket = OrderTicket();
      if((type != OP_BUY && type != OP_SELL) ||
         OrderCloseTime() < cutoffTime ||
         ticket <= LastProcessedTicket)
         continue;

      ArrayResize(tickets, count + 1);
      tickets[count] = ticket;
      count++;
   }

   if(count == 0) return;
   ArraySort(tickets);

   for(int j = 0; j < count; j++)
   {
      if(!SendOrderToApexJournal(tickets[j]))
      {
         g_NextAttempt = TimeLocal() + AJ_RETRY_DELAY_SEC;
         break;
      }
   }
}
