import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  ListingKind,
  ListingStatus,
  UserRole,
  Prisma,
} from './generated/prisma/client.js';
import { v2 as cloudinary } from 'cloudinary';
import cors from 'cors';
import express, { NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

const PORT = Number(process.env.PORT || 4000);
const DATABASE_URL = process.env.DATABASE_URL;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/admin');
const prisma = DATABASE_URL
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) })
  : null;
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true }));
app.post(
  '/api/webhooks/razorpay',
  express.raw({ type: 'application/json' }),
  async (req, res, next) => {
    try {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      const signature = req.header('x-razorpay-signature');
      if (!secret || !signature || !Buffer.isBuffer(req.body))
        return res.status(503).json({ error: 'Razorpay webhook verification is not configured.' });
      const expected = crypto.createHmac('sha256', secret).update(req.body).digest();
      const supplied = Buffer.from(signature, 'hex');
      if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied))
        return res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
      const event = JSON.parse(req.body.toString('utf8'));
      const entity = event.payload?.subscription?.entity;
      if (typeof entity?.id === 'string') {
        const cancelAtPeriodEnd = entity.end_at_cycle_end === true || entity.end_at_cycle_end === 1;
        const statusByEvent: Record<string, string> = {
          'subscription.activated': 'active',
          'subscription.charged': 'active',
          'subscription.updated': String(entity.status || 'pending'),
          'subscription.authenticated': String(entity.status || 'pending'),
          'subscription.paused': 'paused',
          'subscription.resumed': 'active',
          'subscription.halted': 'halted',
          'subscription.cancelled': 'cancelled',
          'subscription.completed': 'completed',
        };
        const status = statusByEvent[event.event];
        if (status) {
          await db().subscriptionRecord.updateMany({
            where: { razorpaySubscriptionId: entity.id },
            data: {
              status:
                status === 'cancelled' &&
                cancelAtPeriodEnd &&
                typeof entity.current_end === 'number' &&
                entity.current_end * 1000 > Date.now()
                  ? 'active'
                  : status,
              cancelAtPeriodEnd,
              ...(typeof entity.current_end === 'number'
                ? { currentPeriodEndsAt: new Date(entity.current_end * 1000) }
                : {}),
            },
          });
        }
      }
      const payment = event.payload?.payment?.entity;
      if (typeof payment?.order_id === 'string') {
        const accessPayment = await db().accessPayment.findUnique({
          where: { razorpayOrderId: payment.order_id },
        });
        if (accessPayment && event.event === 'payment.captured')
          await activateCapturedAccessPayment(accessPayment, payment);
        if (accessPayment && event.event === 'payment.failed' && accessPayment.status !== 'paid')
          await db().accessPayment.update({
            where: { id: accessPayment.id },
            data: { status: 'failed' },
          });
      }
      return res.json({ received: true });
    } catch (error) {
      return next(error);
    }
  },
);
app.use(express.json({ limit: '1mb' }));
app.use('/admin', express.static(ADMIN_DIR));
app.use(
  '/api/auth',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }),
);
type TokenUser = { sub: string; phone: string; role: UserRole };
type AuthRequest = Request & { auth?: TokenUser };
type SignupRequest = Request & { signupPhone?: string };
const asyncRoute =
  (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<any>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve()
      .then(() => fn(req as AuthRequest, res, next))
      .catch(next);
  };
const db = () => {
  if (!prisma) throw Object.assign(new Error('DATABASE_URL is required'), { status: 503 });
  return prisma;
};
const routeParam = (req: Request, key: string) => {
  const value = req.params[key];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
};
const e164 = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, 'Use an international phone number such as +919876543210');
const sendCodeSchema = z.object({ phone: e164 });
const verifySchema = z.object({ phone: e164, code: z.string().regex(/^\d{6}$/) });
const signupSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    role: z.enum(['CUSTOMER', 'OWNER']),
  })
  .strict();
const listingCreate = z.object({
  kind: z.enum(['RENT', 'SALE']),
  propertyType: z.string().trim().min(2).max(50),
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().max(3000).default(''),
  city: z.string().trim().min(2).max(80),
  locality: z.string().trim().min(2).max(120),
  price: z.coerce.number().positive().max(100000000000),
  bedrooms: z.coerce.number().int().min(0).max(20),
  bathrooms: z.coerce.number().int().min(0).max(20),
  areaSqft: z.coerce.number().int().positive().max(1000000),
  areaType: z.enum(['Carpet', 'Built-up', 'Super built-up']).default('Built-up'),
  plotAreaSqft: z.coerce.number().int().positive().max(1000000).optional(),
  balconies: z.coerce.number().int().min(0).max(20).default(0),
  floorNumber: z.coerce.number().int().min(0).max(200).optional(),
  totalFloors: z.coerce.number().int().min(1).max(200).optional(),
  propertyAge: z.string().trim().min(2).max(50).optional(),
  ownershipType: z.string().trim().min(2).max(50).optional(),
  facing: z.string().trim().min(2).max(50).optional(),
  overlooking: z.string().trim().min(2).max(80).optional(),
  flooring: z.string().trim().min(2).max(50).optional(),
  furnishing: z.string().trim().min(2).max(50).optional(),
  parkingSpaces: z.coerce.number().int().min(0).max(50).default(0),
  securityDeposit: z.coerce.number().min(0).max(100000000000).optional(),
  maintenance: z.coerce.number().min(0).max(100000000000).optional(),
  availableFrom: z.coerce.date().optional(),
  leaseMonths: z.coerce.number().int().min(1).max(120).optional(),
  tenantPreference: z.string().trim().min(2).max(80).optional(),
  amenities: z.array(z.string().trim().min(2).max(50)).max(30).default([]),
  imageUrls: z.array(z.string().url()).max(15).default([]),
  videoUrls: z.array(z.string().url()).max(3).default([]),
});
const phoneHash = (phone: string, code: string) =>
  crypto.createHash('sha256').update(`${phone}:${code}:${JWT_SECRET}`).digest('hex');
const emailCodeHash = (email: string, code: string) =>
  crypto.createHash('sha256').update(`${email}:${code}:${JWT_SECRET}`).digest('hex');
const getStagingOtpSettings = () => {
  if (process.env.ENABLE_MOCK_OTP !== 'true') return null;
  if (
    process.env.APP_ENV !== 'staging' ||
    (process.env.RENDER_SERVICE_NAME &&
      process.env.RENDER_SERVICE_NAME !== 'matchmynest-api-staging')
  )
    throw Object.assign(new Error('Mock OTP can only be enabled for staging.'), { status: 503 });
  const code = process.env.STAGING_OTP_CODE || '';
  const phones = (process.env.STAGING_OTP_PHONE_ALLOWLIST || '')
    .split(',')
    .map((phone) => phone.trim())
    .filter(Boolean);
  if (
    !/^\d{6}$/.test(code) ||
    phones.length === 0 ||
    phones.some((phone) => !/^\+[1-9]\d{7,14}$/.test(phone))
  )
    throw Object.assign(new Error('Staging mock OTP is not fully configured.'), { status: 503 });
  return { code, phones: new Set(phones) };
};
const createPhoneOtpChallenge = async (phone: string, code: string) => {
  const database = db();
  await database.otpChallenge.deleteMany({ where: { phone } });
  await database.otpChallenge.create({
    data: {
      phone,
      codeHash: phoneHash(phone, code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });
};
const verifyPhoneOtpChallenge = async (phone: string, code: string) => {
  const challenge = await db().otpChallenge.findFirst({
    where: { phone },
    orderBy: { createdAt: 'desc' },
  });
  if (!challenge || challenge.expiresAt <= new Date() || challenge.attempts >= 5) return false;
  const storedHash = Buffer.from(challenge.codeHash, 'hex');
  const submittedHash = Buffer.from(phoneHash(phone, code), 'hex');
  const verified =
    storedHash.length === submittedHash.length && crypto.timingSafeEqual(storedHash, submittedHash);
  await db().otpChallenge.update({
    where: { id: challenge.id },
    data: { attempts: { increment: 1 } },
  });
  if (verified) await db().otpChallenge.delete({ where: { id: challenge.id } });
  return verified;
};
const makeToken = (user: { id: string; phone: string; role: UserRole }) =>
  jwt.sign({ sub: user.id, phone: user.phone, role: user.role, emailVerified: true }, JWT_SECRET!, {
    expiresIn: '30d',
  });
const makeSignupToken = (phone: string) =>
  jwt.sign({ phone, purpose: 'signup' }, JWT_SECRET!, { expiresIn: '10m' });
const makeEmailVerificationToken = (userId: string) =>
  jwt.sign({ sub: userId, purpose: 'email-verification' }, JWT_SECRET!, { expiresIn: '30m' });
const safeUser = (user: {
  id: string;
  phone: string;
  email: string | null;
  emailVerifiedAt: Date | null;
  name: string | null;
  role: UserRole;
  phoneVerifiedAt: Date | null;
  createdAt: Date;
}) => ({
  id: user.id,
  phone: user.phone,
  email: user.email,
  emailVerifiedAt: user.emailVerifiedAt,
  name: user.name,
  role: user.role,
  phoneVerifiedAt: user.phoneVerifiedAt,
  createdAt: user.createdAt,
});
const formatListing = (listing: any, includeAdvertiser = false, detailsUnlocked = false) => ({
  id: listing.id,
  ownerId: listing.ownerId,
  kind: listing.kind === 'RENT' ? 'Rent' : 'Sale',
  propertyType: listing.propertyType,
  title: listing.title,
  city: listing.city,
  locality: listing.locality,
  price: listing.price.toString(),
  priceLabel:
    listing.kind === 'RENT'
      ? `₹${Number(listing.price).toLocaleString('en-IN')} / month`
      : `₹${Number(listing.price).toLocaleString('en-IN')}`,
  areaSqft: listing.areaSqft,
  areaType: listing.areaType,
  beds: listing.bedrooms,
  baths: listing.bathrooms,
  balconies: listing.balconies,
  area: `${Number(listing.areaSqft).toLocaleString('en-IN')} sq ft`,
  tag: 'Owner reviewed',
  updated: listing.lastConfirmedAt
    ? `Confirmed ${new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-Math.max(0, Math.floor((Date.now() - new Date(listing.lastConfirmedAt).getTime()) / 86400000)), 'day')}`
    : 'Awaiting review',
  image: listing.imageUrls?.[0] || null,
  imageUrls: detailsUnlocked ? listing.imageUrls : listing.imageUrls?.slice(0, 1) || [],
  videoUrls: detailsUnlocked ? listing.videoUrls || [] : [],
  detailsUnlocked,
  status: listing.status,
  rejectionReason: listing.rejectionReason,
  createdAt: listing.createdAt,
  updatedAt: listing.updatedAt,
  ...(detailsUnlocked && includeAdvertiser && listing.owner
    ? {
        advertiser: {
          id: listing.owner.id,
          name: listing.owner.name,
          phone: listing.owner.phone,
          email: listing.owner.emailVerifiedAt ? listing.owner.email : null,
          role: listing.owner.role,
          phoneVerifiedAt: listing.owner.phoneVerifiedAt,
        },
      }
    : {}),
  ...(detailsUnlocked
    ? {
        description: listing.description,
        plotAreaSqft: listing.plotAreaSqft,
        floorNumber: listing.floorNumber,
        totalFloors: listing.totalFloors,
        propertyAge: listing.propertyAge,
        ownershipType: listing.ownershipType,
        facing: listing.facing,
        overlooking: listing.overlooking,
        flooring: listing.flooring,
        furnishing: listing.furnishing,
        parkingSpaces: listing.parkingSpaces,
        securityDeposit: listing.securityDeposit?.toString() ?? null,
        maintenance: listing.maintenance?.toString() ?? null,
        availableFrom: listing.availableFrom,
        leaseMonths: listing.leaseMonths,
        tenantPreference: listing.tenantPreference,
        amenities: listing.amenities,
      }
    : {}),
  ...(typeof listing._count?.views === 'number' ? { viewCount: listing._count.views } : {}),
});

const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token)
    return res.status(401).json({ error: 'Sign in with your verified phone number first.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET!);
    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      payload.purpose === 'signup' ||
      payload.purpose === 'email-verification' ||
      payload.emailVerified !== true
    ) {
      return res.status(401).json({ error: 'Session expired. Please verify your phone again.' });
    }
    (req as AuthRequest).auth = payload as TokenUser;
  } catch {
    return res.status(401).json({ error: 'Session expired. Please verify your phone again.' });
  }
  const user = await db().user.findUnique({
    where: { id: (req as AuthRequest).auth!.sub },
    select: { isActive: true },
  });
  if (!user?.isActive)
    return res.status(403).json({ error: 'This account has been deactivated. Contact support.' });
  next();
};
const optionalAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return next();
  let auth: TokenUser;
  try {
    const payload = jwt.verify(token, JWT_SECRET!);
    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      payload.purpose === 'signup' ||
      payload.purpose === 'email-verification' ||
      payload.emailVerified !== true
    )
      return next();
    auth = payload as TokenUser;
  } catch {
    return next();
  }
  const user = await db().user.findUnique({ where: { id: auth.sub }, select: { isActive: true } });
  if (user?.isActive) (req as AuthRequest).auth = auth;
  next();
};
const requireSignupToken = (req: Request, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token)
    return res.status(401).json({ error: 'Verify your phone number before creating an account.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET!) as { phone?: unknown; purpose?: unknown };
    if (payload.purpose !== 'signup' || typeof payload.phone !== 'string') {
      return res
        .status(401)
        .json({ error: 'Phone verification expired. Please verify your number again.' });
    }
    (req as SignupRequest).signupPhone = payload.phone;
    next();
  } catch {
    return res
      .status(401)
      .json({ error: 'Phone verification expired. Please verify your number again.' });
  }
};
const requireEmailVerificationToken = async (req: Request, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token)
    return res.status(401).json({ error: 'Verify your phone number before verifying your email.' });
  let userId: string;
  try {
    const payload = jwt.verify(token, JWT_SECRET!);
    if (
      typeof payload === 'string' ||
      payload.purpose !== 'email-verification' ||
      typeof payload.sub !== 'string'
    ) {
      return res.status(401).json({ error: 'Email verification expired. Sign in again.' });
    }
    userId = payload.sub;
  } catch {
    return res.status(401).json({ error: 'Email verification expired. Sign in again.' });
  }
  const user = await db().user.findUnique({
    where: { id: userId },
    select: { isActive: true },
  });
  if (!user?.isActive)
    return res.status(403).json({ error: 'This account has been deactivated. Contact support.' });
  (req as AuthRequest).auth = { sub: userId, phone: '', role: UserRole.CUSTOMER };
  next();
};
const requireAdminKey = (req: Request, res: Response, next: NextFunction) => {
  const expected = process.env.ADMIN_API_KEY;
  const supplied = Buffer.from(String(req.header('x-admin-key') || ''));
  const required = Buffer.from(expected || '');
  if (
    !expected ||
    supplied.length !== required.length ||
    !crypto.timingSafeEqual(supplied, required)
  )
    return res.status(401).json({ error: 'Admin credentials required.' });
  next();
};
const requestProvider = async (url: string, init: RequestInit, provider: string) => {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => ({}) as Record<string, unknown>);
  if (!response.ok)
    throw Object.assign(new Error(`${provider} request failed (${response.status}).`), {
      status: 502,
    });
  return body as Record<string, any>;
};
const msg91Headers = () => {
  const authKey = process.env.MSG91_AUTH_KEY;
  if (!authKey) throw Object.assign(new Error('MSG91 is not configured.'), { status: 503 });
  return { authkey: authKey, 'Content-Type': 'application/json' };
};
const isMockMsg91Template = () => process.env.MSG91_TEMPLATE_ID === 'dev_mock_template';
const msg91Mobile = (phone: string) => phone.slice(1);
const sendMsg91Code = async (phone: string) => {
  const templateId = process.env.MSG91_TEMPLATE_ID;
  if (!templateId)
    throw Object.assign(new Error('MSG91 OTP template is not configured.'), { status: 503 });
  const result = await requestProvider(
    `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(templateId)}&mobile=${encodeURIComponent(msg91Mobile(phone))}&otp_length=6&otp_expiry=10`,
    { method: 'POST', headers: msg91Headers(), body: JSON.stringify({}) },
    'MSG91',
  );
  if (String(result.type || '').toLowerCase() !== 'success')
    throw Object.assign(new Error('MSG91 did not accept the OTP request.'), { status: 502 });
};
const verifyMsg91Code = async (phone: string, code: string) => {
  const result = await requestProvider(
    `https://control.msg91.com/api/v5/otp/verify?mobile=${encodeURIComponent(msg91Mobile(phone))}&otp=${encodeURIComponent(code)}`,
    { method: 'GET', headers: msg91Headers() },
    'MSG91',
  );
  return String(result.type || '').toLowerCase() === 'success';
};
const getEmailVerificationConfig = () => {
  const { MSG91_AUTH_KEY, MSG91_EMAIL_TEMPLATE_ID, MSG91_FROM_EMAIL } = process.env;
  if (!MSG91_AUTH_KEY || !MSG91_EMAIL_TEMPLATE_ID || !MSG91_FROM_EMAIL)
    throw Object.assign(new Error('MSG91 email verification is not configured.'), { status: 503 });
  return {
    authKey: MSG91_AUTH_KEY,
    templateId: MSG91_EMAIL_TEMPLATE_ID,
    fromEmail: MSG91_FROM_EMAIL,
  };
};
const sendEmailCode = async (userId: string, email: string) => {
  const { authKey, templateId, fromEmail } = getEmailVerificationConfig();
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await db().emailOtpChallenge.deleteMany({ where: { userId } });
  await db().emailOtpChallenge.create({
    data: {
      userId,
      email,
      codeHash: emailCodeHash(email, code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });
  const senderDomain = fromEmail.split('@')[1];
  await requestProvider(
    'https://control.msg91.com/api/v5/email/send',
    {
      method: 'POST',
      headers: { authkey: authKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template_id: templateId,
        ...(senderDomain ? { domain: senderDomain } : {}),
        from: { email: fromEmail, name: 'MatchMyNest' },
        recipients: [
          {
            to: [{ email, name: '' }],
            variables: { OTP: code, CODE: code, otp: code, code },
          },
        ],
      }),
    },
    'MSG91',
  );
};

const accessPlans = [
  {
    code: 'CUSTOMER_QUARTERLY',
    role: 'CUSTOMER',
    label: 'Quarterly',
    amount: 19900,
    period: 'quarter',
    interval: 3,
  },
  {
    code: 'CUSTOMER_HALFYEARLY',
    role: 'CUSTOMER',
    label: 'Half-yearly',
    amount: 29900,
    period: 'half-year',
    interval: 6,
  },
  {
    code: 'OWNER_QUARTERLY',
    role: 'OWNER',
    label: 'Quarterly',
    amount: 49900,
    period: 'quarter',
    interval: 3,
  },
  {
    code: 'OWNER_HALFYEARLY',
    role: 'OWNER',
    label: 'Half-yearly',
    amount: 69900,
    period: 'half-year',
    interval: 6,
  },
] as const;
type AccessPaymentRecord = {
  id: string;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  planCode: string;
  amount: number;
  currency: string;
  status: string;
  currentPeriodEndsAt: Date | null;
};
const accessPeriodEnd = (planCode: string, startDate: Date) => {
  const plan = accessPlans.find((candidate) => candidate.code === planCode);
  if (!plan) throw new Error(`Unknown access plan: ${planCode}`);
  const endDate = new Date(startDate);
  const day = endDate.getDate();
  endDate.setDate(1);
  endDate.setMonth(endDate.getMonth() + plan.interval);
  const lastDay = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 0).getDate();
  endDate.setDate(Math.min(day, lastDay));
  return endDate;
};
const activateAccessPayment = async (
  accessPayment: AccessPaymentRecord,
  payment: Record<string, any>,
) => {
  if (
    typeof payment.id !== 'string' ||
    payment.order_id !== accessPayment.razorpayOrderId ||
    payment.status !== 'captured' ||
    payment.amount !== accessPayment.amount ||
    payment.currency !== accessPayment.currency
  )
    throw Object.assign(new Error('Razorpay payment does not match the access order.'), {
      status: 400,
    });
  if (accessPayment.status === 'paid') {
    if (accessPayment.razorpayPaymentId !== payment.id)
      throw Object.assign(new Error('This access order was already paid.'), { status: 409 });
    return accessPayment;
  }
  const paymentDate =
    typeof payment.created_at === 'number' ? new Date(payment.created_at * 1000) : new Date();
  return db().accessPayment.update({
    where: { id: accessPayment.id },
    data: {
      razorpayPaymentId: payment.id,
      status: 'paid',
      currentPeriodEndsAt: accessPeriodEnd(accessPayment.planCode, paymentDate),
    },
  });
};
const activateCapturedAccessPayment = async (
  accessPayment: AccessPaymentRecord,
  payment: Record<string, any>,
) => {
  await activateAccessPayment(accessPayment, payment);
};
const hasActiveAccess = async (userId: string) => {
  const now = new Date();
  const [payment, legacySubscription] = await Promise.all([
    db().accessPayment.findFirst({
      where: { userId, status: 'paid', currentPeriodEndsAt: { gt: now } },
      select: { id: true },
    }),
    db().subscriptionRecord.findFirst({
      where: {
        userId,
        status: 'active',
        OR: [{ currentPeriodEndsAt: null }, { currentPeriodEndsAt: { gt: now } }],
      },
      select: { id: true },
    }),
  ]);
  return !!payment || !!legacySubscription;
};
const hasActiveOwnerListingAccess = async (userId: string) => {
  const now = new Date();
  const [payment, legacySubscription] = await Promise.all([
    db().accessPayment.findFirst({
      where: {
        userId,
        planCode: { startsWith: 'OWNER_' },
        status: 'paid',
        currentPeriodEndsAt: { gt: now },
      },
      select: { id: true },
    }),
    db().subscriptionRecord.findFirst({
      where: {
        userId,
        planCode: { startsWith: 'OWNER_' },
        status: 'active',
        OR: [{ currentPeriodEndsAt: null }, { currentPeriodEndsAt: { gt: now } }],
      },
      select: { id: true },
    }),
  ]);
  return !!payment || !!legacySubscription;
};
const razorpayCredentials = () => {
  const { RAZORPAY_MODE, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET)
    throw Object.assign(new Error('Razorpay is not configured.'), { status: 503 });
  if (
    (RAZORPAY_MODE !== 'test' && RAZORPAY_MODE !== 'live') ||
    !RAZORPAY_KEY_ID.startsWith(RAZORPAY_MODE === 'test' ? 'rzp_test_' : 'rzp_live_')
  )
    throw Object.assign(
      new Error('Razorpay key does not match the configured RAZORPAY_MODE.'),
      { status: 503 },
    );
  return { keyId: RAZORPAY_KEY_ID, keySecret: RAZORPAY_KEY_SECRET };
};
const razorpayRequest = async (pathName: string, method: 'GET' | 'POST', body?: unknown) => {
  const { keyId, keySecret } = razorpayCredentials();
  return requestProvider(
    `https://api.razorpay.com/v1/${pathName}`,
    {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    'Razorpay',
  );
};

app.get(
  '/api/health',
  asyncRoute(async (_req, res) => {
    await db().$queryRaw`SELECT 1`;
    res.json({ ok: true, service: 'homekind-api', database: 'connected' });
  }),
);

app.post(
  '/api/uploads/signature',
  requireAuth,
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }),
  asyncRoute(async (req, res) => {
    const { resourceType } = z
      .object({ resourceType: z.enum(['image', 'video']) })
      .strict()
      .parse(req.body);
    const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
    if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
      return res.status(503).json({
        error:
          'Cloudinary media uploads are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in api/.env, then restart the API.',
      });
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `homekind/listings/${req.auth!.sub}`;
    const signature = cloudinary.utils.api_sign_request(
      { folder, timestamp },
      CLOUDINARY_API_SECRET,
    );
    res.json({
      cloudName: CLOUDINARY_CLOUD_NAME,
      apiKey: CLOUDINARY_API_KEY,
      timestamp,
      folder,
      signature,
      resourceType,
    });
  }),
);

app.post(
  '/api/auth/request-code',
  asyncRoute(async (req, res) => {
    const { phone } = sendCodeSchema.parse(req.body);
    const existingUser = await db().user.findUnique({
      where: { phone },
      select: { isActive: true },
    });
    if (existingUser && !existingUser.isActive)
      return res.status(403).json({ error: 'This account has been deactivated. Contact support.' });
    const stagingOtp = getStagingOtpSettings();
    if (stagingOtp) {
      if (!stagingOtp.phones.has(phone))
        return res.status(403).json({ error: 'This phone number is not enabled for staging OTP.' });
      await createPhoneOtpChallenge(phone, stagingOtp.code);
      return res.json({ message: 'Staging verification code sent.', expiresInSeconds: 600 });
    }
    const mockMsg91Template = process.env.SMS_MODE === 'msg91' && isMockMsg91Template();
    if (mockMsg91Template && process.env.NODE_ENV === 'production')
      return res
        .status(503)
        .json({ error: 'The MSG91 development template cannot be used in production.' });
    if (process.env.SMS_MODE === 'msg91' && !mockMsg91Template) {
      await sendMsg91Code(phone);
      return res.json({ message: 'Verification code sent by SMS.', expiresInSeconds: 600 });
    }
    if (process.env.SMS_MODE !== 'dev' && !mockMsg91Template)
      return res.status(503).json({ error: 'Set SMS_MODE=msg91 and configure MSG91 credentials.' });
    if (process.env.NODE_ENV === 'production')
      return res.status(503).json({ error: 'SMS is not configured.' });
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    await createPhoneOtpChallenge(phone, code);
    console.log(`[DEV SMS] ${phone}: ${code} (expires in 10 minutes)`);
    res.json({
      message: 'Development verification code created. Check the API terminal.',
      expiresInSeconds: 600,
    });
  }),
);

app.post(
  '/api/auth/verify-code',
  asyncRoute(async (req, res) => {
    const input = verifySchema.parse(req.body);
    let verified = false;
    const stagingOtp = getStagingOtpSettings();
    const mockMsg91Template = process.env.SMS_MODE === 'msg91' && isMockMsg91Template();
    if (stagingOtp) {
      if (!stagingOtp.phones.has(input.phone))
        return res.status(403).json({ error: 'This phone number is not enabled for staging OTP.' });
      verified = await verifyPhoneOtpChallenge(input.phone, input.code);
    } else if (mockMsg91Template && process.env.NODE_ENV === 'production')
      return res
        .status(503)
        .json({ error: 'The MSG91 development template cannot be used in production.' });
    else if (process.env.SMS_MODE === 'msg91' && !mockMsg91Template) {
      verified = await verifyMsg91Code(input.phone, input.code);
    } else if (
      (process.env.SMS_MODE === 'dev' || mockMsg91Template) &&
      process.env.NODE_ENV !== 'production'
    ) {
      verified = await verifyPhoneOtpChallenge(input.phone, input.code);
    } else {
      return res.status(503).json({ error: 'Set SMS_MODE=msg91 and configure MSG91 credentials.' });
    }
    if (!verified)
      return res
        .status(400)
        .json({ error: 'That code is incorrect or expired. Request a new one and try again.' });
    const existingUser = await db().user.findUnique({ where: { phone: input.phone } });
    if (existingUser && !existingUser.isActive)
      return res.status(403).json({ error: 'This account has been deactivated. Contact support.' });
    if (!existingUser)
      return res.json({ accountExists: false, registrationToken: makeSignupToken(input.phone) });
    const user = await db().user.update({
      where: { id: existingUser.id },
      data: { phoneVerifiedAt: new Date() },
    });
    if (!user.emailVerifiedAt) {
      return res.json({
        accountExists: true,
        emailVerificationRequired: true,
        emailVerificationToken: makeEmailVerificationToken(user.id),
        user: safeUser(user),
      });
    }
    res.json({ accountExists: true, token: makeToken(user), user: safeUser(user) });
  }),
);
app.post(
  '/api/auth/signup',
  requireSignupToken,
  asyncRoute(async (req, res) => {
    const input = signupSchema.parse(req.body);
    getEmailVerificationConfig();
    const phone = (req as SignupRequest).signupPhone!;
    try {
      const user = await db().user.create({
        data: {
          phone,
          email: input.email,
          name: input.name,
          role: input.role,
          phoneVerifiedAt: new Date(),
        },
      });
      await sendEmailCode(user.id, input.email);
      res.status(201).json({
        emailVerificationRequired: true,
        emailVerificationToken: makeEmailVerificationToken(user.id),
        email: input.email,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return res.status(409).json({
          error: 'That phone number or email address is already associated with an account.',
        });
      }
      throw error;
    }
  }),
);
app.post(
  '/api/auth/email/request-code',
  requireEmailVerificationToken,
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 5 }),
  asyncRoute(async (req, res) => {
    const { email } = z
      .object({
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((value) => value.toLowerCase()),
      })
      .strict()
      .parse(req.body);
    const user = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    if (user.emailVerifiedAt)
      return res.status(409).json({ error: 'This account already has a verified email address.' });
    getEmailVerificationConfig();
    if (user.email !== email) {
      const existing = await db().user.findUnique({ where: { email } });
      if (existing && existing.id !== user.id)
        return res
          .status(409)
          .json({ error: 'That email address is already associated with an account.' });
      await db().user.update({ where: { id: user.id }, data: { email } });
    }
    await sendEmailCode(user.id, email);
    res.json({ message: 'Email verification code sent.', expiresInSeconds: 600 });
  }),
);
app.post(
  '/api/auth/email/verify-code',
  requireEmailVerificationToken,
  asyncRoute(async (req, res) => {
    const { code } = z
      .object({ code: z.string().regex(/^\d{6}$/) })
      .strict()
      .parse(req.body);
    const user = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!user?.email) return res.status(400).json({ error: 'Request an email code first.' });
    const challenge = await db().emailOtpChallenge.findFirst({
      where: { userId: user.id, email: user.email },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt <= new Date() || challenge.attempts >= 5)
      return res
        .status(400)
        .json({ error: 'That code is incorrect or expired. Request a new one.' });
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const supplied = Buffer.from(emailCodeHash(user.email, code), 'hex');
    const verified =
      expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
    await db().emailOtpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    if (!verified)
      return res
        .status(400)
        .json({ error: 'That code is incorrect or expired. Request a new one.' });
    const updatedUser = await db().user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date() },
    });
    await db().emailOtpChallenge.delete({ where: { id: challenge.id } });
    res.json({ token: makeToken(updatedUser), user: safeUser(updatedUser) });
  }),
);

app.get(
  '/api/me',
  requireAuth,
  asyncRoute(async (req, res) => {
    const user = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    res.json({ user: safeUser(user) });
  }),
);
app.patch(
  '/api/me',
  requireAuth,
  asyncRoute(async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        role: z.enum(['CUSTOMER', 'OWNER']).optional(),
      })
      .strict()
      .parse(req.body);
    const user = await db().user.update({ where: { id: req.auth!.sub }, data: parsed });
    res.json({ user: safeUser(user) });
  }),
);

app.get(
  '/api/listings',
  optionalAuth,
  asyncRoute(async (req, res) => {
    const kind =
      req.query.kind === 'Rent' ? 'RENT' : req.query.kind === 'Sale' ? 'SALE' : undefined;
    const where: Prisma.ListingWhereInput = {
      status: 'ACTIVE',
      owner: { isActive: true },
      ...(kind ? { kind } : {}),
      ...(typeof req.query.city === 'string'
        ? { city: { contains: req.query.city, mode: 'insensitive' } }
        : {}),
      ...(typeof req.query.locality === 'string'
        ? { locality: { contains: req.query.locality, mode: 'insensitive' } }
        : {}),
      ...(req.query.bedrooms ? { bedrooms: Number(req.query.bedrooms) } : {}),
    };
    const rows = await db().listing.findMany({
      where,
      include: { owner: true },
      orderBy: { lastConfirmedAt: 'desc' },
      take: 100,
    });
    const unlocked = req.auth ? await hasActiveAccess(req.auth.sub) : false;
    res.json({
      listings: rows.map((row) => formatListing(row, false, unlocked)),
      count: rows.length,
    });
  }),
);
app.get(
  '/api/listings/:id',
  optionalAuth,
  asyncRoute(async (req, res) => {
    const listing = await db().listing.findFirst({
      where: { id: routeParam(req, 'id'), status: 'ACTIVE', owner: { isActive: true } },
      include: { owner: true },
    });
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    const unlocked =
      req.auth?.sub === listing.ownerId ||
      (!!req.auth && (await hasActiveAccess(req.auth.sub)));
    if (req.auth && listing.ownerId !== req.auth.sub) {
      await db().listingView.upsert({
        where: { listingId_userId: { listingId: listing.id, userId: req.auth.sub } },
        update: { visitCount: { increment: 1 }, lastViewedAt: new Date() },
        create: { listingId: listing.id, userId: req.auth.sub },
      });
    }
    res.json({ listing: formatListing(listing, unlocked, unlocked) });
  }),
);
app.get(
  '/api/me/listings',
  requireAuth,
  asyncRoute(async (req, res) => {
    const rows = await db().listing.findMany({
      where: { ownerId: req.auth!.sub },
      include: { owner: true, _count: { select: { views: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ listings: rows.map((row) => formatListing(row, true, true)) });
  }),
);
app.post(
  '/api/listings',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = listingCreate.parse(req.body);
    const owner = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!owner?.phoneVerifiedAt)
      return res.status(403).json({ error: 'Verify your phone before creating a listing.' });
    if (owner.role !== 'OWNER')
      return res.status(403).json({ error: 'Set your account role to Owner before listing a home.' });
    if (!(await hasActiveOwnerListingAccess(owner.id)))
      return res
        .status(403)
        .json({ error: 'An active Owner access pass is required before submitting a listing.' });
    const { price, securityDeposit, maintenance, ...fields } = input;
    const listing = await db().listing.create({
      data: {
        ...fields,
        kind: input.kind as ListingKind,
        price: new Prisma.Decimal(price),
        ...(securityDeposit !== undefined
          ? { securityDeposit: new Prisma.Decimal(securityDeposit) }
          : {}),
        ...(maintenance !== undefined ? { maintenance: new Prisma.Decimal(maintenance) } : {}),
        ownerId: owner.id,
        status: ListingStatus.PENDING,
      },
      include: { owner: true },
    });
    res.status(201).json({
      listing: formatListing(listing, false, true),
      message: 'Listing submitted for verification and review.',
    });
  }),
);
app.patch(
  '/api/listings/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const id = routeParam(req, 'id');
    const input = listingCreate
      .partial()
      .extend({ status: z.enum(['PAUSED', 'CLOSED']).optional() })
      .strict()
      .parse(req.body);
    const existing = await db().listing.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Listing not found.' });
    if (existing.ownerId !== req.auth!.sub)
      return res.status(403).json({ error: 'You can only edit your own listings.' });
    const { status, price, securityDeposit, maintenance, ...fields } = input;
    const listing = await db().listing.update({
      where: { id },
      data: {
        ...fields,
        ...(price !== undefined ? { price: new Prisma.Decimal(price) } : {}),
        ...(securityDeposit !== undefined
          ? { securityDeposit: new Prisma.Decimal(securityDeposit) }
          : {}),
        ...(maintenance !== undefined ? { maintenance: new Prisma.Decimal(maintenance) } : {}),
        ...(status ? { status: status as ListingStatus } : {}),
      },
      include: { owner: true },
    });
    res.json({ listing: formatListing(listing, false, true) });
  }),
);
app.delete(
  '/api/listings/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const existing = await db().listing.findUnique({ where: { id: routeParam(req, 'id') } });
    if (!existing) return res.status(404).json({ error: 'Listing not found.' });
    if (existing.ownerId !== req.auth!.sub)
      return res.status(403).json({ error: 'You can only delete your own listings.' });
    await db().listing.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);

app.get(
  '/api/me/saved',
  requireAuth,
  asyncRoute(async (req, res) => {
    const rows = await db().savedListing.findMany({
      where: {
        userId: req.auth!.sub,
        listing: { status: 'ACTIVE', owner: { isActive: true } },
      },
      include: { listing: { include: { owner: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const unlocked = await hasActiveAccess(req.auth!.sub);
    res.json({ listings: rows.map((row) => formatListing(row.listing, false, unlocked)) });
  }),
);
app.put(
  '/api/me/saved/:listingId',
  requireAuth,
  asyncRoute(async (req, res) => {
    const item = await db().listing.findFirst({
      where: {
        id: routeParam(req, 'listingId'),
        status: 'ACTIVE',
        owner: { isActive: true },
      },
    });
    if (!item) return res.status(404).json({ error: 'Listing not found.' });
    await db().savedListing.upsert({
      where: { userId_listingId: { userId: req.auth!.sub, listingId: item.id } },
      update: {},
      create: { userId: req.auth!.sub, listingId: item.id },
    });
    res.json({ ok: true, saved: true });
  }),
);
app.delete(
  '/api/me/saved/:listingId',
  requireAuth,
  asyncRoute(async (req, res) => {
    await db().savedListing.deleteMany({
      where: { userId: req.auth!.sub, listingId: routeParam(req, 'listingId') },
    });
    res.json({ ok: true, saved: false });
  }),
);
app.post(
  '/api/listings/:id/enquiries',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = z.object({ message: z.string().trim().min(2).max(1000) }).parse(req.body);
    const user = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!user?.phoneVerifiedAt || !user.emailVerifiedAt)
      return res
        .status(403)
        .json({ error: 'Verify your phone and email before contacting an advertiser.' });
    const listing = await db().listing.findFirst({
      where: { id: routeParam(req, 'id'), status: 'ACTIVE', owner: { isActive: true } },
    });
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    if (listing.ownerId === user.id)
      return res.status(400).json({ error: 'You cannot enquire about your own listing.' });
    if (!(await hasActiveAccess(user.id)))
      return res
        .status(403)
        .json({ error: 'An active access pass is required to contact an advertiser.' });
    const enquiry = await db().enquiry.create({
      data: { userId: user.id, listingId: listing.id, message: input.message },
    });
    res.status(201).json({ enquiry });
  }),
);
app.get(
  '/api/me/enquiries',
  requireAuth,
  asyncRoute(async (req, res) => {
    const rows = await db().enquiry.findMany({
      where: { userId: req.auth!.sub },
      include: { listing: { include: { owner: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const unlocked = await hasActiveAccess(req.auth!.sub);
    res.json({
      enquiries: rows.map((row) => ({
        ...row,
        listing: formatListing(row.listing, false, unlocked),
      })),
    });
  }),
);

app.get(
  '/api/subscription/plans',
  asyncRoute(async (_req, res) => {
    res.json({
      customer: accessPlans
        .filter((plan) => plan.role === 'CUSTOMER')
        .map(({ code, label, amount, period }) => ({
          code,
          label,
          amount: amount / 100,
          currency: 'INR',
          period,
        })),
      owner: accessPlans
        .filter((plan) => plan.role === 'OWNER')
        .map(({ code, label, amount, period }) => ({
          code,
          label,
          amount: amount / 100,
          currency: 'INR',
          period,
        })),
    });
  }),
);
app.get(
  '/api/me/access',
  requireAuth,
  rateLimit({ windowMs: 60 * 1000, limit: 10 }),
  asyncRoute(async (req, res) => {
    const user = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!user?.emailVerifiedAt)
      return res.status(403).json({ error: 'Verify your email before managing listing access.' });
    let payment = await db().accessPayment.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    const hasRoleAccess =
      user.role === 'OWNER'
        ? await hasActiveOwnerListingAccess(user.id)
        : await hasActiveAccess(user.id);
    if (payment?.status === 'pending' && !hasRoleAccess) {
      const current = await razorpayRequest(
        `orders/${encodeURIComponent(payment.razorpayOrderId)}/payments`,
        'GET',
      );
      const capturedPayment = Array.isArray(current.items)
        ? current.items.find((item: Record<string, any>) => item.status === 'captured')
        : null;
      if (capturedPayment) {
        await activateAccessPayment(payment, capturedPayment);
        payment = await db().accessPayment.findUnique({
          where: { id: payment.id },
        });
      }
    }
    const active = await hasActiveAccess(user.id);
    const role = user.role === 'CUSTOMER' ? 'CUSTOMER' : 'OWNER';
    const ownerListingActive =
      user.role === 'OWNER' ? await hasActiveOwnerListingAccess(user.id) : false;
    const roleAccessActive = role === 'OWNER' ? ownerListingActive : active;
    const plans = accessPlans
      .filter((plan) => plan.role === role)
      .filter(() => !roleAccessActive)
      .map(({ code, label, amount, period }) => ({
        code,
        label,
        amount: amount / 100,
        currency: 'INR',
        period,
      }));
    const legacySubscription = await db().subscriptionRecord.findFirst({
      where: {
        userId: user.id,
        status: 'active',
        OR: [{ currentPeriodEndsAt: null }, { currentPeriodEndsAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
    });
    const currentPayment =
      payment?.status === 'paid' &&
      payment.currentPeriodEndsAt &&
      payment.currentPeriodEndsAt > new Date()
        ? payment
        : null;
    const currentAccess = currentPayment || legacySubscription || payment;
    res.json({
      active,
      ownerListingActive,
      plans,
      access: currentAccess
        ? {
            billingType: currentPayment || (!legacySubscription && payment) ? 'one_time' : 'legacy_subscription',
            status: currentAccess.status,
            planCode: currentAccess.planCode,
            currentPeriodEndsAt: currentAccess.currentPeriodEndsAt,
            ...('cancelAtPeriodEnd' in currentAccess
              ? { cancelAtPeriodEnd: currentAccess.cancelAtPeriodEnd }
              : {}),
          }
        : null,
    });
  }),
);
app.post(
  '/api/me/access/orders',
  requireAuth,
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 5 }),
  asyncRoute(async (req, res) => {
    const { planCode } = z
      .object({
        planCode: z.enum([
          'CUSTOMER_QUARTERLY',
          'CUSTOMER_HALFYEARLY',
          'OWNER_QUARTERLY',
          'OWNER_HALFYEARLY',
        ]),
      })
      .strict()
      .parse(req.body);
    const user = await db().user.findUnique({ where: { id: req.auth!.sub } });
    if (!user?.emailVerifiedAt)
      return res.status(403).json({ error: 'Verify your email before purchasing access.' });
    const hasRoleAccess =
      user.role === 'OWNER'
        ? await hasActiveOwnerListingAccess(user.id)
        : await hasActiveAccess(user.id);
    if (hasRoleAccess)
      return res.status(409).json({ error: 'Your account already has active listing access.' });
    const expectedRole = user.role === 'CUSTOMER' ? 'CUSTOMER' : 'OWNER';
    const plan = accessPlans.find(
      (item) => item.code === planCode && item.role === expectedRole,
    );
    if (!plan)
      return res.status(400).json({ error: 'That access plan is not available for your account role.' });
    const order = await razorpayRequest('orders', 'POST', {
      amount: plan.amount,
      currency: 'INR',
      receipt: `mm_${crypto.randomUUID()}`,
      notes: { matchmynest_user_id: user.id, access_plan_code: plan.code },
    });
    if (
      typeof order.id !== 'string' ||
      order.amount !== plan.amount ||
      order.currency !== 'INR' ||
      order.status !== 'created'
    )
      throw Object.assign(new Error('Razorpay did not return the expected payment order.'), {
        status: 502,
      });
    await db().accessPayment.create({
      data: {
        userId: user.id,
        razorpayOrderId: order.id,
        planCode: plan.code,
        amount: plan.amount,
        currency: 'INR',
        status: 'pending',
      },
    });
    const { keyId } = razorpayCredentials();
    res.status(201).json({
      orderId: order.id,
      keyId,
      amount: plan.amount,
      currency: 'INR',
      name: 'MatchMyNest',
      description: `${plan.label} listing access`,
      prefill: {
        name: user.name || undefined,
        email: user.email || undefined,
        contact: user.phone,
      },
    });
  }),
);
app.post(
  '/api/me/access/verify',
  requireAuth,
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }),
  asyncRoute(async (req, res) => {
    const input = z
      .object({
        razorpay_order_id: z.string().min(1).max(64),
        razorpay_payment_id: z.string().min(1).max(64),
        razorpay_signature: z.string().min(1).max(256),
      })
      .strict()
      .parse(req.body);
    const accessPayment = await db().accessPayment.findFirst({
      where: { razorpayOrderId: input.razorpay_order_id, userId: req.auth!.sub },
    });
    if (!accessPayment) return res.status(404).json({ error: 'Payment order not found.' });
    const { keySecret } = razorpayCredentials();
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${input.razorpay_order_id}|${input.razorpay_payment_id}`)
      .digest();
    const suppliedSignature = Buffer.from(input.razorpay_signature, 'hex');
    if (
      suppliedSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(expectedSignature, suppliedSignature)
    )
      return res.status(400).json({ error: 'Razorpay payment signature is invalid.' });
    const payment = await razorpayRequest(
      `payments/${encodeURIComponent(input.razorpay_payment_id)}`,
      'GET',
    );
    if (payment.order_id !== input.razorpay_order_id || payment.status !== 'captured')
      return res.status(409).json({ error: 'Payment has not been captured yet.' });
    const updated = await activateAccessPayment(accessPayment, payment);
    res.json({
      active: await hasActiveAccess(req.auth!.sub),
      currentPeriodEndsAt: updated.currentPeriodEndsAt,
    });
  }),
);
app.post(
  '/api/me/subscription/cancel',
  requireAuth,
  asyncRoute(async (req, res) => {
    const subscription = await db().subscriptionRecord.findFirst({
      where: {
        userId: req.auth!.sub,
        status: 'active',
        cancelAtPeriodEnd: false,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!subscription)
      return res.status(404).json({ error: 'No active subscription can be cancelled.' });
    const result = await razorpayRequest(
      `subscriptions/${encodeURIComponent(subscription.razorpaySubscriptionId)}/cancel`,
      'POST',
      { cancel_at_cycle_end: 1 },
    );
    const updated = await db().subscriptionRecord.update({
      where: { id: subscription.id },
      data: {
        cancelAtPeriodEnd: true,
        ...(typeof result.current_end === 'number'
          ? { currentPeriodEndsAt: new Date(result.current_end * 1000) }
          : {}),
      },
    });
    res.json({
      subscription: {
        status: updated.status,
        planCode: updated.planCode,
        cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
        currentPeriodEndsAt: updated.currentPeriodEndsAt,
      },
    });
  }),
);
app.get(
  '/api/admin/listings',
  requireAdminKey,
  asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const status =
      typeof req.query.status === 'string' &&
      ['PENDING', 'ACTIVE', 'PAUSED', 'CLOSED', 'REJECTED'].includes(req.query.status)
        ? (req.query.status as ListingStatus)
        : ListingStatus.PENDING;
    const rows = await db().listing.findMany({
      where: { status },
      include: { owner: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    res.json({ listings: rows.map((row) => formatListing(row, true, true)) });
  }),
);
app.post(
  '/api/admin/users',
  requireAdminKey,
  asyncRoute(async (req, res) => {
    const input = signupSchema.extend({ phone: e164 }).parse(req.body);
    try {
      const user = await db().user.create({
        data: {
          name: input.name,
          email: input.email,
          phone: input.phone,
          role: input.role,
        },
        select: { id: true, name: true, email: true, phone: true, role: true, isActive: true },
      });
      res.status(201).json({ user });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return res.status(409).json({ error: 'A user with that phone or email already exists.' });
      throw error;
    }
  }),
);
app.patch(
  '/api/admin/users/:id/active',
  requireAdminKey,
  asyncRoute(async (req, res) => {
    const { isActive } = z.object({ isActive: z.boolean() }).strict().parse(req.body);
    const user = await db().user.update({
      where: { id: routeParam(req, 'id') },
      data: { isActive },
      select: { id: true, name: true, isActive: true },
    });
    res.json({ user });
  }),
);
app.get(
  '/api/admin/records/:section',
  requireAdminKey,
  asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const section = z
      .enum([
        'users',
        'listings',
        'enquiries',
        'access_payments',
        'subscriptions',
        'listing_views',
        'listing_reviews',
      ])
      .parse(routeParam(req, 'section'));
    const { limit, offset } = z
      .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).max(100000).default(0),
      })
      .parse(req.query);
    const database = db();
    let records: unknown[];
    let total: number;
    switch (section) {
      case 'users': {
        const select = {
          id: true,
          name: true,
          role: true,
          isActive: true,
          phone: true,
          email: true,
          phoneVerifiedAt: true,
          emailVerifiedAt: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { listings: true, enquiries: true, accessPayments: true, subscriptions: true },
          },
        } as const;
        [records, total] = await Promise.all([
          database.user.findMany({
            select,
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.user.count(),
        ]);
        break;
      }
      case 'listings': {
        const [rows, count] = await Promise.all([
          database.listing.findMany({
            include: {
              owner: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                  email: true,
                  role: true,
                  phoneVerifiedAt: true,
                },
              },
              _count: { select: { views: true, enquiries: true, savedBy: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.listing.count(),
        ]);
        records = rows.map((row) => {
          const formatted = formatListing(row, true, true);
          return {
            ...formatted,
            advertiser: row.owner
              ? { ...formatted.advertiser, email: row.owner.email }
              : null,
            enquiryCount: row._count.enquiries,
            savedCount: row._count.savedBy,
          };
        });
        total = count;
        break;
      }
      case 'enquiries': {
        [records, total] = await Promise.all([
          database.enquiry.findMany({
            select: {
              id: true,
              message: true,
              createdAt: true,
              user: { select: { id: true, name: true, phone: true, email: true } },
              listing: { select: { id: true, title: true, city: true, locality: true, status: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.enquiry.count(),
        ]);
        break;
      }
      case 'access_payments': {
        [records, total] = await Promise.all([
          database.accessPayment.findMany({
            select: {
              id: true,
              razorpayOrderId: true,
              razorpayPaymentId: true,
              planCode: true,
              amount: true,
              currency: true,
              status: true,
              currentPeriodEndsAt: true,
              createdAt: true,
              user: { select: { id: true, name: true, phone: true, email: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.accessPayment.count(),
        ]);
        break;
      }
      case 'subscriptions': {
        [records, total] = await Promise.all([
          database.subscriptionRecord.findMany({
            select: {
              id: true,
              razorpaySubscriptionId: true,
              planCode: true,
              status: true,
              cancelAtPeriodEnd: true,
              currentPeriodEndsAt: true,
              createdAt: true,
              user: { select: { id: true, name: true, phone: true, email: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.subscriptionRecord.count(),
        ]);
        break;
      }
      case 'listing_views': {
        [records, total] = await Promise.all([
          database.listingView.findMany({
            select: {
              visitCount: true,
              lastViewedAt: true,
              user: { select: { id: true, name: true, phone: true, email: true } },
              listing: { select: { id: true, title: true, city: true, locality: true } },
            },
            orderBy: { lastViewedAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.listingView.count(),
        ]);
        break;
      }
      case 'listing_reviews': {
        const [rows, count] = await Promise.all([
          database.listingReview.findMany({
            select: {
              id: true,
              listingId: true,
              status: true,
              reason: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          database.listingReview.count(),
        ]);
        const listings = rows.length
          ? await database.listing.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.listingId))] } },
              select: {
                id: true,
                title: true,
                city: true,
                locality: true,
                owner: { select: { id: true, name: true, phone: true, email: true } },
              },
            })
          : [];
        const listingsById = new Map(listings.map((listing) => [listing.id, listing]));
        records = rows.map((row) => ({
          ...row,
          listing: listingsById.get(row.listingId) || null,
        }));
        total = count;
        break;
      }
    }
    res.json({
      records,
      total,
      offset,
      limit,
      nextOffset: offset + records.length < total ? offset + records.length : null,
    });
  }),
);
app.patch(
  '/api/admin/listings/:id/review',
  requireAdminKey,
  asyncRoute(async (req, res) => {
    const input = z
      .object({ status: z.enum(['ACTIVE', 'REJECTED']), reason: z.string().max(500).optional() })
      .parse(req.body);
    const listing = await db().$transaction(async (tx) => {
      const updated = await tx.listing.update({
        where: { id: routeParam(req, 'id') },
        data: {
          status: input.status,
          lastConfirmedAt: input.status === 'ACTIVE' ? new Date() : undefined,
          rejectionReason:
            input.status === 'REJECTED'
              ? input.reason || 'Please update your listing details.'
              : null,
        },
        include: { owner: true },
      });
      await tx.listingReview.create({
        data: { listingId: updated.id, status: input.status, reason: input.reason || null },
      });
      return updated;
    });
    res.json({ listing: formatListing(listing, false, true) });
  }),
);

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof z.ZodError)
    return res.status(400).json({
      error: 'Please check the submitted fields.',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
    return res.status(409).json({ error: 'That record already exists.' });
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025')
    return res.status(404).json({ error: 'Record not found.' });
  const status = Number(err.status) || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error:
      status === 503 && err instanceof Error
        ? err.message
        : status >= 500
          ? 'Something went wrong. Check the API terminal for details.'
          : err.message,
  });
});

if (!JWT_SECRET || JWT_SECRET.length < 32)
  throw new Error('Set JWT_SECRET to a random string with at least 32 characters.');
if (!DATABASE_URL) throw new Error('Set DATABASE_URL before starting MatchMyNest API.');
app.listen(PORT, '0.0.0.0', () => console.log(`MatchMyNest API listening on 0.0.0.0:${PORT}`));
