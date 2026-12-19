import crypto from 'node:crypto';

export const LICENSE_SECRET_SALT =
  process.env.POS_LICENSE_SECRET || 'ADITYA_POS_SECRET_2026';

export const PLAN_DURATION_DAYS = Object.freeze({
  '30D': 30,
  '180D': 180,
  '365D': 365,
});

export const INVALID_LICENSE_MESSAGE =
  'Invalid license key. Please contact support for a valid renewal key.';

/**
 * Generates the 6-character uppercase SHA-256 verification prefix from
 * PLAN + "-" + SECRET_SALT + "-" + SERIAL.
 */
export function computeLicenseCode(plan, serial, secretSalt = LICENSE_SECRET_SALT) {
  return crypto
    .createHash('sha256')
    .update(`${plan}-${secretSalt}-${serial}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
}

/**
 * Builds a complete signed subscription key for a supported plan (30D, 180D, 365D).
 */
export function generateLicenseKey(planInput = '365D', serialInput = '') {
  const plan = String(planInput || '365D').trim().toUpperCase();
  if (!Object.hasOwn(PLAN_DURATION_DAYS, plan)) {
    throw new Error('Plan must be one of: 30D, 180D, 365D');
  }

  const sanitizedSerial = String(serialInput || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  const serial =
    sanitizedSerial || crypto.randomBytes(3).toString('hex').toUpperCase();
  const code = computeLicenseCode(plan, serial);

  return {
    key: `ADITYA-${plan}-${serial}-${code}`,
    plan,
    serial,
    code,
    days: PLAN_DURATION_DAYS[plan],
  };
}

/**
 * Verifies a subscription key against the SHA-256 checksum using constant-time comparison.
 */
export function verifyLicenseKey(rawKey) {
  const normalized = String(rawKey || '').trim().toUpperCase();
  const match =
    /^ADITYA-(30D|180D|365D)-([A-Z0-9]{1,24})-([A-F0-9]{6})$/.exec(normalized);
  if (!match) {
    return { valid: false };
  }

  const [, plan, serial, providedCode] = match;
  const expectedCode = computeLicenseCode(plan, serial);
  const actualBuf = Buffer.from(providedCode, 'utf8');
  const expectedBuf = Buffer.from(expectedCode, 'utf8');

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { valid: false };
  }

  return {
    valid: true,
    key: normalized,
    plan,
    serial,
    code: providedCode,
    days: PLAN_DURATION_DAYS[plan],
  };
}
