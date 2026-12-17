import User from '../models/user.model.js';
import { verifyAccessToken } from '../utils/token.utils.js';

export const DEFAULT_MAX_SOCKETS_PER_USER = 5;
const MAX_TIMER_MS = 2_147_483_647;

function createSocketAuthError(message, code, status = 401) {
  const err = new Error(message);
  err.data = { code, status };
  return err;
}

export function releaseUserSocket(connectionRegistry, userId, socketId) {
  if (!userId || !socketId) {
    return;
  }
  const userSockets = connectionRegistry.get(userId);
  if (!userSockets) {
    return;
  }
  userSockets.delete(socketId);
  if (userSockets.size === 0) {
    connectionRegistry.delete(userId);
  }
}

export function createSocketAuthMiddleware({
  isShuttingDown,
  connectionRegistry,
  maxSocketsPerUser = DEFAULT_MAX_SOCKETS_PER_USER,
}) {
  return async (socket, next) => {
    try {
      if (isShuttingDown()) {
        return next(
          createSocketAuthError('Server is shutting down', 'SERVER_SHUTDOWN', 503),
        );
      }

      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || token.trim().length === 0) {
        return next(createSocketAuthError('Authentication required', 'AUTH_INVALID', 401));
      }

      let payload;
      try {
        payload = verifyAccessToken(token.trim());
      } catch (err) {
        const isExpired = err?.message === 'Access token expired';
        return next(
          createSocketAuthError(
            isExpired ? 'Access token expired' : 'Invalid authentication credentials',
            isExpired ? 'AUTH_EXPIRED' : 'AUTH_INVALID',
            401,
          ),
        );
      }

      const user = await User.findById(payload.sub)
        .select('_id name email emailVerified')
        .lean();

      if (!user || user.emailVerified !== true) {
        return next(
          createSocketAuthError('Invalid authentication session', 'AUTH_INVALID', 401),
        );
      }

      if (isShuttingDown()) {
        return next(
          createSocketAuthError('Server is shutting down', 'SERVER_SHUTDOWN', 503),
        );
      }

      const userId = user._id.toString();
      const tokenExpMs =
        typeof payload.exp === 'number' && Number.isFinite(payload.exp)
          ? payload.exp * 1000
          : Date.now() + 15 * 60_000;

      if (Date.now() >= tokenExpMs) {
        return next(
          createSocketAuthError('Access token expired', 'AUTH_EXPIRED', 401),
        );
      }

      // Synchronous non-awaiting critical section guarantees atomic per-user limit enforcement
      let userSockets = connectionRegistry.get(userId);
      if (!userSockets) {
        userSockets = new Set();
        connectionRegistry.set(userId, userSockets);
      }
      if (userSockets.size >= maxSocketsPerUser) {
        return next(
          createSocketAuthError(
            'Too many active streaming connections for this user',
            'TOO_MANY_CONNECTIONS',
            429,
          ),
        );
      }

      userSockets.add(socket.id);
      socket.once('disconnect', () => {
        releaseUserSocket(connectionRegistry, userId, socket.id);
      });

      socket.data.user = {
        id: userId,
        name: user.name,
        email: user.email,
      };
      socket.data.tokenExpMs = tokenExpMs;

      return next();
    } catch {
      return next(createSocketAuthError('Authentication failed', 'AUTH_INVALID', 401));
    }
  };
}

export function scheduleSocketTokenExpiry(socket) {
  const remainingMs = (socket.data?.tokenExpMs ?? 0) - Date.now();
  if (remainingMs <= 0) {
    socket.emit('market:auth_error', {
      code: 'AUTH_EXPIRED',
      message: 'Access token expired',
    });
    socket.disconnect(true);
    return null;
  }

  const delayMs = Math.min(remainingMs, MAX_TIMER_MS);
  const timer = setTimeout(() => {
    if (!socket.connected) {
      return;
    }
    if (Date.now() < (socket.data?.tokenExpMs ?? 0)) {
      scheduleSocketTokenExpiry(socket);
      return;
    }
    socket.emit('market:auth_error', {
      code: 'AUTH_EXPIRED',
      message: 'Access token expired',
    });
    socket.disconnect(true);
  }, delayMs);

  return timer;
}
