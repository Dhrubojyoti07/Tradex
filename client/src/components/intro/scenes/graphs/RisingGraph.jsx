import { GRAPH_IDS } from '@/components/intro/scenes/graphs/graphFormations';
import { MarketGraphBase } from '@/components/intro/scenes/graphs/MarketGraphBase';

export function RisingGraph({ progressRef, mode }) {
  return (
    <MarketGraphBase
      graphId={GRAPH_IDS.RISING}
      progressRef={progressRef}
      mode={mode}
    />
  );
}
