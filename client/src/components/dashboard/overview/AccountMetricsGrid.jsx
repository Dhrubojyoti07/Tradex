import { AccountSummary } from '@/components/trading/AccountSummary';
import { usePortfolioQuery } from '@/hooks/useTradingQueries';

export function AccountMetricsGrid({ isLoading = false }) {
  const portfolioQuery = usePortfolioQuery();
  const effectiveLoading = isLoading || (portfolioQuery.isLoading && !portfolioQuery.data);

  return (
    <AccountSummary
      summary={portfolioQuery.data?.summary || null}
      isLoading={effectiveLoading}
    />
  );
}
