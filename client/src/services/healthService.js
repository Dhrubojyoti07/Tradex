import { apiClient } from '@/lib/axios';

export async function fetchApiHealth() {
  const { data } = await apiClient.get('/health');
  return data;
}
