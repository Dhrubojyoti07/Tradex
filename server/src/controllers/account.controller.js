import { getOrCreateUserAccount } from '../services/account.service.js';

export async function getVirtualAccount(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const account = await getOrCreateUserAccount(req.user.id);
    return res.status(200).json({
      success: true,
      simulated: true,
      account,
    });
  } catch (error) {
    return next(error);
  }
}
