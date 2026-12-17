import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { createCorsOriginChecker } from './config/cors.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/auth.routes.js';
import marketRoutes from './routes/market.routes.js';
import watchlistRoutes from './routes/watchlist.routes.js';
import accountRoutes from './routes/account.routes.js';
import portfolioRoutes from './routes/portfolio.routes.js';
import orderRoutes from './routes/order.routes.js';
import tradeRoutes from './routes/trade.routes.js';
import ledgerRoutes from './routes/ledger.routes.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

// Trust first reverse proxy hop (Render / Railway / Cloudflare) for req.ip and rate limiting
app.set('trust proxy', 1);

app.use(
  cors({
    origin: createCorsOriginChecker(),
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/markets', marketRoutes);
app.use('/api/watchlist', watchlistRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/trades', tradeRoutes);
app.use('/api/ledger', ledgerRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
