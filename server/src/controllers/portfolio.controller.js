import { getUserPortfolioSnapshot } from '../services/portfolio.service.js';

export async function getPortfolio(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const portfolio = await getUserPortfolioSnapshot(req.user.id);
    return res.status(200).json({
      success: true,
      ...portfolio,
    });
  } catch (error) {
    return next(error);
  }
}
