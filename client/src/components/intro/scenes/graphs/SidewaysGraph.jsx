import { GRAPH_IDS } from '@/components/intro/scenes/graphs/graphFormations';
import { MarketGraphBase } from '@/components/intro/scenes/graphs/MarketGraphBase';

export function SidewaysGraph({ progressRef, mode }) {
  return (
    <MarketGraphBase
      graphId={GRAPH_IDS.SIDEWAYS}
      progressRef={progressRef}
      mode={mode}
    />
  );
}
