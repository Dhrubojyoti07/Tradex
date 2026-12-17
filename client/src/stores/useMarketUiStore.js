import { create } from 'zustand';

export const MARKET_SECTORS = [
  'Technology',
  'Energy',
  'Financials',
  'Infrastructure',
  'Healthcare',
  'Automotive',
  'Consumer',
];

export const MARKET_CATEGORIES = [
  { value: 'SIM_LARGE', label: 'Large Cap' },
  { value: 'SIM_MID', label: 'Mid Cap' },
  { value: 'SIM_GROWTH', label: 'Growth' },
];

export const CHART_INTERVALS = ['1m', '5m', '15m', '1h', '1d'];

export const useMarketUiStore = create((set) => ({
  searchQuery: '',
  sector: '',
  category: '',
  page: 1,
  limit: 20,
  selectedSymbol: 'INDV',
  selectedInterval: '1m',

  setSearchQuery: (searchQuery) => set({ searchQuery, page: 1 }),
  setSector: (sector) => set({ sector, page: 1 }),
  setCategory: (category) => set({ category, page: 1 }),
  setPage: (page) => set({ page }),
  setSelectedSymbol: (selectedSymbol) =>
    set({ selectedSymbol: String(selectedSymbol || '').trim().toUpperCase() }),
  setSelectedInterval: (selectedInterval) => set({ selectedInterval }),
  resetFilters: () =>
    set({
      searchQuery: '',
      sector: '',
      category: '',
      page: 1,
    }),
}));
