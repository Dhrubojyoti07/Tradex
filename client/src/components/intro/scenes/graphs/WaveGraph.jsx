import { GRAPH_IDS } from '@/components/intro/scenes/graphs/graphFormations';
import { MarketGraphBase } from '@/components/intro/scenes/graphs/MarketGraphBase';

export function WaveGraph({ progressRef, mode }) {
  return (
    <MarketGraphBase
      graphId={GRAPH_IDS.WAVE}
      progressRef={progressRef}
      mode={mode}
    />
  );
}
