import mongoose from 'mongoose';
import Holding from '../models/holding.model.js';
import Instrument from '../models/instrument.model.js';
import MarketState from '../models/marketState.model.js';
import { MoneyDecimal } from '../utils/money.utils.js';
import { getOrCreateUserAccount } from './account.service.js';

export async function getUserPortfolioSnapshot(userId) {
  const normalizedUserId = new mongoose.Types.ObjectId(userId);
  const account = await getOrCreateUserAccount(normalizedUserId);

  const holdings = await Holding.find({
    accountId: account._id,
    $or: [{ totalQuantity: { $gt: 0 } }, { reservedQuantity: { $gt: 0 } }],
  })
    .sort({ symbol: 1 })
    .lean();

  const symbols = holdings.map((h) => h.symbol);
  const [instruments, marketState] = await Promise.all([
    symbols.length
      ? Instrument.find({ symbol: { $in: symbols } })
          .select('symbol name sector category currentPriceMinor previousCloseMinor tickSizeMinor tradingStatus seq lastTickAt')
          .lean()
      : Promise.resolve([]),
    MarketState.findOne({ key: 'global' })
      .select('status pauseReason fencingToken tickCounter sessionNumber')
      .lean(),
  ]);

  const instrumentBySymbol = new Map(instruments.map((inst) => [inst.symbol, inst]));

  let totalMarketValueMinor = 0;
  let totalCostBasisMinor = 0;
  let totalUnrealizedPnlMinor = 0;

  const preliminaryHoldings = holdings.map((holding) => {
    const inst = instrumentBySymbol.get(holding.symbol);
    const currentPriceMinor = inst?.currentPriceMinor ?? holding.averageCostMinor;
    const marketValueMinor = new MoneyDecimal(currentPriceMinor)
      .mul(holding.totalQuantity)
      .toNumber();
    const unrealizedPnlMinor = marketValueMinor - holding.costBasisMinor;
    const unrealizedPnlPct =
      holding.costBasisMinor > 0
        ? new MoneyDecimal(unrealizedPnlMinor)
            .div(holding.costBasisMinor)
            .mul(100)
            .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN)
            .toNumber()
        : 0;

    totalMarketValueMinor += marketValueMinor;
    totalCostBasisMinor += holding.costBasisMinor;
    totalUnrealizedPnlMinor += unrealizedPnlMinor;

    return {
      ...holding,
      name: inst?.name || holding.symbol,
      sector: inst?.sector || null,
      category: inst?.category || null,
      currentPriceMinor,
      previousCloseMinor: inst?.previousCloseMinor ?? currentPriceMinor,
      marketValueMinor,
      unrealizedPnlMinor,
      unrealizedPnlPct,
      quoteSeq: inst?.seq ?? 0,
      simulated: true,
    };
  });

  const totalEquityMinor = account.totalCashMinor + totalMarketValueMinor;
  const totalPnlMinor = account.realizedPnlMinor + totalUnrealizedPnlMinor;
  const totalReturnPct =
    account.initialCashMinor > 0
      ? new MoneyDecimal(totalPnlMinor)
          .div(account.initialCashMinor)
          .mul(100)
          .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN)
          .toNumber()
      : 0;

  const enrichedHoldings = preliminaryHoldings.map((item) => ({
    ...item,
    allocationPct:
      totalEquityMinor > 0
        ? new MoneyDecimal(item.marketValueMinor)
            .div(totalEquityMinor)
            .mul(100)
            .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN)
            .toNumber()
        : 0,
  }));

  return {
    simulated: true,
    isSimulated: true,
    disclaimer: 'SIMULATED VIRTUAL PORTFOLIO — NOT REAL MONEY OR BROKERAGE HOLDINGS',
    account: {
      ...account,
      simulated: true,
    },
    marketStatus: marketState?.status || 'PAUSED',
    summary: {
      initialCashMinor: account.initialCashMinor,
      totalCashMinor: account.totalCashMinor,
      availableCashMinor: account.availableCashMinor,
      reservedCashMinor: account.reservedCashMinor,
      totalHoldingsValueMinor: totalMarketValueMinor,
      totalCostBasisMinor,
      totalEquityMinor,
      unrealizedPnlMinor: totalUnrealizedPnlMinor,
      realizedPnlMinor: account.realizedPnlMinor,
      totalPnlMinor,
      totalReturnPct,
      positionsCount: enrichedHoldings.length,
      cashAllocationPct:
        totalEquityMinor > 0
          ? new MoneyDecimal(account.totalCashMinor)
              .div(totalEquityMinor)
              .mul(100)
              .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN)
              .toNumber()
          : 100,
    },
    holdings: enrichedHoldings,
  };
}
