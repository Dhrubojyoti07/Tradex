import { getOrCreateUserAccount } from '../services/account.service.js';
import { getUserLedgerHistory } from '../services/ledger.service.js';

export async function getLedgerHistory(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    // Ensure lazy account creation + initial ledger entry exist
    await getOrCreateUserAccount(req.user.id);
    const result = await getUserLedgerHistory({
      userId: req.user.id,
      ...req.validatedQuery,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}
