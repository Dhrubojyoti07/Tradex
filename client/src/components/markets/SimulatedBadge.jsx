import { Badge } from '@/components/ui/badge';

export function SimulatedBadge({
  live = false,
  snapshotOnly = false,
  className = '',
}) {
  const label = live
    ? 'SIMULATED · LIVE'
    : snapshotOnly
      ? 'SIMULATED · SNAPSHOT'
      : 'SIMULATED';

  return (
    <Badge
      variant={live ? 'lime' : 'default'}
      className={className}
      title="Fictional simulated market prices only — not real NSE/BSE data"
    >
      {label}
    </Badge>
  );
}
