import User from '../models/user.model.js';
import { AppError } from '../utils/appError.js';
import { verifyAccessToken } from '../utils/token.utils.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', 401);
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError('Authentication required', 401);
    }

    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub);

    if (!user || !user.emailVerified) {
      throw new AppError('Invalid or inactive authentication session', 401);
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
    };

    return next();
  } catch (error) {
    return next(error);
  }
}
