import { apiClient } from '@/lib/axios';

export async function fetchVirtualAccount() {
  const { data } = await apiClient.get('/account');
  return data.account;
}

export async function fetchPortfolioSnapshot() {
  const { data } = await apiClient.get('/portfolio');
  return data;
}

export async function fetchOrders(params = {}) {
  const query = {};
  if (params.status) query.status = params.status;
  if (params.symbol) query.symbol = params.symbol;
  if (params.side) query.side = params.side;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const { data } = await apiClient.get('/orders', { params: query });
  return data;
}

export async function fetchOrderExecutions(orderId) {
  const { data } = await apiClient.get(`/orders/${orderId}/executions`);
  return data;
}

export async function submitOrder(payload, idempotencyKey) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const { data } = await apiClient.post('/orders', payload, { headers });
  return data;
}

export async function cancelOrderById(orderId) {
  const { data } = await apiClient.delete(`/orders/${orderId}`);
  return data;
}

export async function fetchTrades(params = {}) {
  const query = {};
  if (params.symbol) query.symbol = params.symbol;
  if (params.side) query.side = params.side;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const { data } = await apiClient.get('/trades', { params: query });
  return data;
}

export async function fetchLedgerEntries(params = {}) {
  const query = {};
  if (params.type) query.type = params.type;
  if (params.symbol) query.symbol = params.symbol;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const { data } = await apiClient.get('/ledger', { params: query });
  return data;
}
