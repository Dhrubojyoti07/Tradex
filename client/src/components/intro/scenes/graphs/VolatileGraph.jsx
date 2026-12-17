import { GRAPH_IDS } from '@/components/intro/scenes/graphs/graphFormations';
import { MarketGraphBase } from '@/components/intro/scenes/graphs/MarketGraphBase';

export function VolatileGraph({ progressRef, mode }) {
  return (
    <MarketGraphBase
      graphId={GRAPH_IDS.VOLATILE}
      progressRef={progressRef}
      mode={mode}
    />
  );
}
