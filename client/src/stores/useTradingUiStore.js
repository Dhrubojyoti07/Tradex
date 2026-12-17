import { create } from 'zustand';

export const useTradingUiStore = create((set) => ({
  orderStatusFilter: '',
  orderSymbolFilter: '',
  orderSideFilter: '',
  ordersPage: 1,
  tradesSymbolFilter: '',
  tradesSideFilter: '',
  tradesPage: 1,
  historyTab: 'trades', // 'trades' | 'ledger'
  ledgerTypeFilter: '',
  ledgerPage: 1,

  setOrderStatusFilter: (orderStatusFilter) => set({ orderStatusFilter, ordersPage: 1 }),
  setOrderSymbolFilter: (orderSymbolFilter) =>
    set({
      orderSymbolFilter: String(orderSymbolFilter || '').toUpperCase(),
      ordersPage: 1,
    }),
  setOrderSideFilter: (orderSideFilter) => set({ orderSideFilter, ordersPage: 1 }),
  setOrdersPage: (ordersPage) => set({ ordersPage }),

  setTradesSymbolFilter: (tradesSymbolFilter) =>
    set({
      tradesSymbolFilter: String(tradesSymbolFilter || '').toUpperCase(),
      tradesPage: 1,
    }),
  setTradesSideFilter: (tradesSideFilter) => set({ tradesSideFilter, tradesPage: 1 }),
  setTradesPage: (tradesPage) => set({ tradesPage }),

  setHistoryTab: (historyTab) => set({ historyTab }),
  setLedgerTypeFilter: (ledgerTypeFilter) => set({ ledgerTypeFilter, ledgerPage: 1 }),
  setLedgerPage: (ledgerPage) => set({ ledgerPage }),

  resetTradingFilters: () =>
    set({
      orderStatusFilter: '',
      orderSymbolFilter: '',
      orderSideFilter: '',
      ordersPage: 1,
      tradesSymbolFilter: '',
      tradesSideFilter: '',
      tradesPage: 1,
      ledgerTypeFilter: '',
      ledgerPage: 1,
    }),
}));
