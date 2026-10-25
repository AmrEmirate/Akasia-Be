import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export const JWT_SECRET = process.env.JWT_SECRET || 'akasia_logistik_super_secret_jwt_key_2026';

export interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  role: 'AKASIA_PUSAT' | 'SUB_AGENT';
  agentId: string | null;
  branchName: string;
}

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Middleware to require and verify valid JWT authentication token
 */
export function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Akses Ditolak: Token autentikasi wajib disertakan. Harap login terlebih dahulu.',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthenticatedUser;
    req.user = decoded;
    next();
  } catch (err: any) {
    return res.status(401).json({
      success: false,
      message: 'Akses Ditolak: Sesi Anda telah kedaluwarsa atau token tidak valid. Silakan login kembali.',
    });
  }
}

/**
 * Middleware to enforce role-based access control (RBAC)
 */
export function requireRole(...allowedRoles: Array<'AKASIA_PUSAT' | 'SUB_AGENT'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Akses Ditolak: Anda belum terautentikasi.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Akses Ditolak (403 Forbidden): Akun Anda (${req.user.role}) tidak memiliki izin untuk mengakses fitur ini. Fitur ini hanya untuk: ${allowedRoles.join(', ')}.`,
      });
    }

    next();
  };
}

/**
 * Optional token authentication (extracts user if token present, does not reject if missing)
 */
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as AuthenticatedUser;
      req.user = decoded;
    } catch (_) {
      // Ignore token failure in optional mode
    }
  }
  next();
}
