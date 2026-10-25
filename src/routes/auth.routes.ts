import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../prisma/client';
import { JWT_SECRET } from '../middleware/auth.middleware';

const router = Router();

// Standard Pre-configured Accounts (Fallback & Initial System Users)
const DEFAULT_ACCOUNTS = [
  {
    username: 'admin_pusat',
    password: 'password123',
    fullName: 'Superadmin Akasia Sentral',
    email: 'admin@akasialogistik.co.id',
    phone: '0811-9988-7700',
    role: 'AKASIA_PUSAT',
    agentId: null,
    branchName: 'Kantor Pusat Akasia Logistik',
  },
  {
    username: 'kasir_kuningan',
    password: 'password123',
    fullName: 'Budi Santoso (Kasir Kuningan)',
    email: 'kuningan@akasialogistik.co.id',
    phone: '0811-2233-4455',
    role: 'SUB_AGENT',
    agentId: 'AG-0418',
    branchName: 'Gerai Kuningan Tower 2',
  },
  {
    username: 'kasir_sudirman',
    password: 'password123',
    fullName: 'Dewi Lestari (Kasir Sudirman)',
    email: 'sudirman@akasialogistik.co.id',
    phone: '0812-3344-5566',
    role: 'SUB_AGENT',
    agentId: 'AG-0419',
    branchName: 'Gerai Sudirman Plaza',
  },
];

// Helper to determine permissions per role
function getRolePermissions(role: string) {
  const isPusat = role === 'AKASIA_PUSAT';
  return {
    isPusat,
    isSubAgent: !isPusat,
    canAccessPos: true,
    canAccessManifest: true,
    canAccessCentralSettlement: isPusat,
    canAccessSubAgentSettlement: true,
    canAuditAllBranches: isPusat,
    canPayoutSubAgents: isPusat,
    roleTitle: isPusat
      ? 'Superadmin Akasia Sentral (Klaim 25% ID Express)'
      : 'Kasir / Petugas Loket Gerai (Bagi Hasil 20%)',
  };
}

// Helper to generate JWT token
function generateToken(payload: any) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username dan password wajib diisi',
      });
    }

    const cleanUsername = String(username).trim().toLowerCase();

    // 1. Try fetching user from database
    let user: any = null;
    try {
      user = await prisma.user.findFirst({
        where: {
          OR: [
            { username: { equals: cleanUsername, mode: 'insensitive' } },
            { email: { equals: cleanUsername, mode: 'insensitive' } },
          ],
          isActive: true,
        },
        include: { agent: true },
      });
    } catch (dbErr) {
      console.log('Database query user skipped/offline, checking standard accounts');
    }

    // If user found in database
    if (user) {
      const isPasswordValid = bcrypt.compareSync(password, user.passwordHash);
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Password yang Anda masukkan salah',
        });
      }

      const tokenPayload = {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        agentId: user.agent?.agentId || user.agentId,
        branchName: user.agent?.branchName || (user.role === 'AKASIA_PUSAT' ? 'Kantor Pusat Akasia Logistik' : 'Gerai Sub-Agent'),
      };

      const token = generateToken(tokenPayload);

      return res.json({
        success: true,
        message: `Login berhasil sebagai ${user.fullName} (${user.role})`,
        token,
        user: {
          ...tokenPayload,
          permissions: getRolePermissions(user.role),
        },
      });
    }

    // 2. Check default accounts (allows immediate zero-config login & local demo)
    const defaultMatch = DEFAULT_ACCOUNTS.find(
      (a) => a.username.toLowerCase() === cleanUsername && a.password === password
    );

    if (defaultMatch) {
      // Find actual agent if exists in DB
      let boundAgent: any = null;
      if (defaultMatch.agentId) {
        try {
          boundAgent = await prisma.agent.findFirst({
            where: { agentId: defaultMatch.agentId },
          });
        } catch (_) {}
      }

      const tokenPayload = {
        id: `usr-${defaultMatch.username}`,
        username: defaultMatch.username,
        fullName: defaultMatch.fullName,
        role: defaultMatch.role,
        agentId: boundAgent?.agentId || defaultMatch.agentId,
        branchName: boundAgent?.branchName || defaultMatch.branchName,
      };

      const token = generateToken(tokenPayload);

      return res.json({
        success: true,
        message: `Login berhasil sebagai ${defaultMatch.fullName} (${defaultMatch.role})`,
        token,
        user: {
          ...tokenPayload,
          permissions: getRolePermissions(defaultMatch.role),
        },
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Username atau password tidak ditemukan. Periksa kembali akun Anda.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/auth/me (Check current session from JWT)
router.get('/me', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Token autentikasi tidak ditemukan. Harap login kembali.',
      });
    }

    const token = authHeader.split(' ')[1];
    try {
      const decoded: any = jwt.verify(token, JWT_SECRET);
      return res.json({
        success: true,
        user: {
          ...decoded,
          permissions: getRolePermissions(decoded.role),
        },
      });
    } catch (jwtErr) {
      return res.status(401).json({
        success: false,
        message: 'Token kedaluwarsa atau tidak valid. Silakan login kembali.',
      });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/auth/logout
router.post('/logout', (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Sesi berhasil diakhiri (Logout sukses)',
  });
});

export default router;
