import { GRAPH_IDS } from '@/components/intro/scenes/graphs/graphFormations';
import { MarketGraphBase } from '@/components/intro/scenes/graphs/MarketGraphBase';

export function FallingGraph({ progressRef, mode }) {
  return (
    <MarketGraphBase
      graphId={GRAPH_IDS.FALLING}
      progressRef={progressRef}
      mode={mode}
    />
  );
}
