import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'url';
import { sequelize } from './src/config/database.js';
import routes from './src/routes/index.js';
import { errorHandler } from './src/middleware/errorHandler.js';
import { AppError } from './src/utils/AppError.js';
import { requestId } from './src/middleware/requestId.js';
import { requestLogger } from './src/middleware/requestLogger.js';
import { seedDatabase } from './src/config/seed.js';
import { migrateUp } from './src/migrations/run.js';
import { csrfProtection } from './src/middleware/csrf.js';

dotenv.config({ path: '../.env' });
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Parse TRUST_PROXY safely to prevent X-Forwarded-For spoofing & permissive trust-all (SEC-10)
export const resolveTrustProxy = (rawValue) => {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return 1;
  }

  if (typeof rawValue === 'boolean') {
    return rawValue ? 1 : false;
  }

  if (typeof rawValue === 'number') {
    return Number.isInteger(rawValue) && rawValue > 0 ? rawValue : false;
  }

  const normalized = String(rawValue).trim();
  const lower = normalized.toLowerCase();

  if (lower === 'false' || lower === '0' || lower === 'off' || lower === 'none') {
    return false;
  }

  // Never return boolean `true` (trusting all proxies allows trivial X-Forwarded-For spoofing
  // and triggers ERR_ERL_PERMISSIVE_TRUST_PROXY in express-rate-limit v8)
  if (lower === 'true') {
    return 1;
  }

  if (/^\d+$/.test(normalized)) {
    const hops = Number.parseInt(normalized, 10);
    return hops > 0 ? hops : false;
  }

  return normalized;
};

// Trust reverse proxy according to deployment topology (Render/Nginx = 1 hop, direct = false, or subnet CIDR)
app.set('trust proxy', resolveTrustProxy(process.env.TRUST_PROXY));

const isTestEnv = process.env.NODE_ENV === 'test';

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  skip: (req) => isTestEnv && !req.headers['x-test-rate-limit'],
  standardHeaders: 'draft-7',
  legacyHeaders: false
});

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 5,
  skip: (req) => isTestEnv && !req.headers['x-test-rate-limit'],
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Qua nhieu lan dang nhap. Vui long thu lai sau 1 phut.'
  }
});

// Configure strict CORS origin allowlist (exact match, no wildcard domains)
export const parseAllowedOrigins = (clientUrl) => {
  const raw = clientUrl || 'http://localhost:5173';
  return raw
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter((url) => Boolean(url) && url !== '*');
};

export const isOriginAllowed = (origin, allowedOrigins) => {
  if (!origin) return true;
  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  return allowedOrigins.includes(normalizedOrigin);
};

app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"]
      }
    },
    frameguard: { action: 'deny' },
    hsts: { maxAge: 31536000, includeSubDomains: true },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);

// Prevent caching sensitive API responses & set Permissions-Policy (OWASP ZAP 10015, 10049, 10063)
app.use('/api', (_req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

app.use(requestId);
app.use(requestLogger);
app.use(cors({
  origin: (origin, callback) => {
    const allowedOrigins = parseAllowedOrigins(process.env.CLIENT_URL);
    if (isOriginAllowed(origin, allowedOrigins)) {
      return callback(null, true);
    }
    return callback(new AppError(`CORS blocked: Origin ${origin} is not allowed.`, 403, 'CORS_BLOCKED'));
  },
  credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-XSRF-Token', 'X-Request-Id'],
  exposedHeaders: ['X-CSRF-Token', 'X-XSRF-Token', 'X-Request-Id']
}));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());
app.use('/api/auth/login', loginLimiter);
app.use('/api', apiLimiter);
app.use('/api', csrfProtection);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    system: 'Enterprise Employee Portal API',
    organization: 'Fu Sheng Industrial (Vietnam) Co., Ltd.',
    environment: process.env.NODE_ENV || 'development',
    requestId: req.id,
    timestamp: new Date().toISOString()
  });
});

app.use('/api', routes);

// Catch-all handler for unmatched routes
app.use((req, res, next) => {
  next(new AppError(`Đường dẫn API ${req.method} ${req.originalUrl} không tồn tại.`, 404, 'NOT_FOUND'));
});

app.use(errorHandler);

let serverInstance = null;

export const startServer = async () => {
  try {
    await sequelize.authenticate();
    console.log('MySQL database connected successfully.');

    if (process.env.DB_SYNC !== 'false') {
      await sequelize.sync({ alter: process.env.DB_SYNC_ALTER !== 'false' });
      console.log('Database models synchronized.');
    } else if (process.env.DB_MIGRATE !== 'false') {
      // Production: apply pending numbered migrations (idempotent) before seeding,
      // so new columns (e.g. deleted_at from 011) exist before any model query runs.
      await migrateUp();
    }

    if (process.env.DB_SEED !== 'false' && process.env.NODE_ENV !== 'production') {
      await seedDatabase();
      console.log('Seed data ensured.');
    } else if (process.env.NODE_ENV === 'production' && process.env.DB_SEED === 'true') {
      console.warn('[server] DB_SEED=true is ignored in production to prevent creating default accounts.');
    }

    serverInstance = app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
      console.log(`Health check: http://localhost:${PORT}/api/health`);
    });
  } catch (error) {
    console.error('Unable to connect to the database:', error);
    process.exit(1);
  }
};

const handleShutdown = async (signal) => {
  console.log(`Received ${signal}. Gracefully shutting down...`);
  if (serverInstance) {
    serverInstance.close(async () => {
      console.log('HTTP server closed.');
      try {
        await sequelize.close();
        console.log('Sequelize database connection closed.');
      } catch (err) {
        console.error('Error closing database connection:', err);
      }
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectRun) {
  startServer();
}

export default app;
