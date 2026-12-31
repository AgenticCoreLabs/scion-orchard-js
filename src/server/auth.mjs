// The company login. EdDSA (Ed25519) and RS256 (what most login services sign with) JWT, RFC 7517 JWKS multi-key rotation, and jti revocation denylist
// with zero-restart mtime hot-reloading. Uses Node 24 built-in `node:crypto` and `node:fs`
// only (0 npm dependencies).

import crypto from 'node:crypto';
import fs from 'node:fs';
import { fail } from '../base/errors.mjs';

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function b64urlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Loads an RFC 7517 JWKS JSON file: OKP/Ed25519 and RSA (2048 bits or more) public keys.
 * A key of another kind, or one that is not for signatures, is left out.
 * Returns Map<kid, KeyObject> plus a list of all KeyObjects (for tokens without `kid`).
 */
export function loadJwksFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const doc = JSON.parse(raw);
  if (!doc || !Array.isArray(doc.keys)) fail('DAMAGED', 'JWKS file must contain a "keys" array');
  const byKid = new Map();
  const all = [];
  for (const jwk of doc.keys) {
    if (!jwk || (jwk.use !== undefined && jwk.use !== 'sig')) continue;
    let key = null;
    if (jwk.kty === 'OKP' && jwk.crv === 'Ed25519' && typeof jwk.x === 'string') key = { kty: 'OKP', crv: 'Ed25519', x: jwk.x };
    if (jwk.kty === 'RSA' && (jwk.alg === undefined || jwk.alg === 'RS256') && typeof jwk.n === 'string' && typeof jwk.e === 'string') key = { kty: 'RSA', n: jwk.n, e: jwk.e };
    if (!key) continue;
    const keyObj = crypto.createPublicKey({ key, format: 'jwk' });
    if (key.kty === 'RSA' && keyObj.asymmetricKeyDetails.modulusLength < 2048) continue;
    all.push(keyObj);
    if (typeof jwk.kid === 'string' && jwk.kid.length > 0) byKid.set(jwk.kid, keyObj);
  }
  return { byKid, all };
}

/**
 * Loads a jti revocation denylist file (JSON array of strings, JSON { revoked: [...] },
 * or newline-separated jti values). Returns Set<string>.
 */
export function loadJtiDenylistFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return new Set();
  if (raw.startsWith('[') || raw.startsWith('{')) {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.revoked) ? parsed.revoked : [];
    return new Set(list.filter((v) => typeof v === 'string' && v.length > 0));
  }
  return new Set(
    raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#')),
  );
}

/**
 * Signs an RFC 8037 EdDSA JWT using a Node KeyObject (Ed25519 private key).
 */
export function signEdDsaJwt(claims, privateKey, kid = null) {
  const header = kid ? { alg: 'EdDSA', typ: 'JWT', kid } : { alg: 'EdDSA', typ: 'JWT' };
  const h = b64urlEncode(JSON.stringify(header));
  const p = b64urlEncode(JSON.stringify(claims));
  const signingInput = Buffer.from(`${h}.${p}`, 'ascii');
  const sig = crypto.sign(null, signingInput, privateKey);
  return `${h}.${p}.${b64urlEncode(sig)}`;
}

// The way each algorithm is checked, and the one kind of key it takes. (The kind is looked
// at so that a token cannot choose to be checked with a key of the other kind.)
const ALGORITHMS = { EdDSA: { kind: 'ed25519', digest: null }, RS256: { kind: 'rsa', digest: 'sha256' } };

/**
 * Verifies an EdDSA or RS256 JWT against a JWKS key set + optional jti denylist,
 * issuer, audience, and clock skew. The denylist holds token ids (jti), and "sub:NAME" for a
 * person whose every token is refused. opts.strict: a token without an end is refused.
 */
export function verifyEdDsaJwt(token, opts = {}) {
  if (typeof token !== 'string') return { ok: false, reason: 'missing_token' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed_jwt' };
  let header;
  let claims;
  let sig;
  try {
    header = JSON.parse(b64urlDecode(parts[0]).toString('utf8'));
    claims = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
    sig = b64urlDecode(parts[2]);
  } catch {
    return { ok: false, reason: 'invalid_jwt_encoding' };
  }
  const how = header && Object.hasOwn(ALGORITHMS, header.alg) ? ALGORITHMS[header.alg] : null;
  if (!how) return { ok: false, reason: 'unsupported_alg' };
  if (!claims || typeof claims !== 'object') return { ok: false, reason: 'invalid_claims' };

  const jwks = opts.jwks || { byKid: new Map(), all: [] };
  const candidates = [];
  if (typeof header.kid === 'string' && jwks.byKid.has(header.kid)) {
    candidates.push(jwks.byKid.get(header.kid));
  } else {
    candidates.push(...jwks.all);
  }
  for (let i = candidates.length - 1; i >= 0; i--) if (candidates[i].asymmetricKeyType !== how.kind) candidates.splice(i, 1);
  if (!candidates.length) return { ok: false, reason: 'unknown_key' };

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'ascii');
  let validSig = false;
  for (const keyObj of candidates) {
    if (crypto.verify(how.digest, signingInput, keyObj, sig)) {
      validSig = true;
      break;
    }
  }
  if (!validSig) return { ok: false, reason: 'invalid_signature' };

  const nowSec = Math.floor((opts.clock ? opts.clock() : Date.now()) / 1000);
  const skew = Number.isFinite(opts.skewSecs) ? opts.skewSecs : 30;
  if (opts.strict && typeof claims.exp !== 'number') return { ok: false, reason: 'token_without_end' };
  if (typeof claims.exp === 'number' && nowSec > claims.exp + skew) {
    return { ok: false, reason: 'token_expired' };
  }
  if (typeof claims.nbf === 'number' && nowSec + skew < claims.nbf) {
    return { ok: false, reason: 'token_not_yet_valid' };
  }
  if (opts.issuer && claims.iss !== opts.issuer) {
    return { ok: false, reason: 'issuer_mismatch' };
  }
  if (opts.audience) {
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(opts.audience)) return { ok: false, reason: 'audience_mismatch' };
  }
  if (opts.denylist && typeof claims.jti === 'string' && opts.denylist.has(claims.jti)) {
    return { ok: false, reason: 'token_revoked' };
  }
  if (opts.denylist && typeof claims.sub === 'string' && opts.denylist.has(`sub:${claims.sub}`)) {
    return { ok: false, reason: 'login_refused' };
  }
  return { ok: true, header, claims };
}

/**
 * The login of a server, from the rule book of its store and the two files. null: the
 * company has no login set, and gave no key file. Whatever is set by half is refused, so
 * that a server never runs open while its owner believes it asks for the login.
 */
export function companyLogin({ issuer, audience, jwksFile, denylistFile, clock }) {
  if (!issuer && !audience && !jwksFile) return null;
  if (!issuer || !audience) fail('USAGE', 'the login is not set up: the rule book needs both login.issuer and login.audience (orchard rules set, or orchard company setup)');
  if (!jwksFile) fail('USAGE', 'this store asks for the company login, and the server has no keys to check it with: give the key file of your login service with --jwks FILE (or set ORCHARD_JWKS_FILE)');
  const checked = (file, load, what) => {
    try {
      return load(file);
    } catch (err) {
      return fail('USAGE', `${what} ${file} cannot be read (${err.code || err.message})`);
    }
  };
  if (!checked(jwksFile, loadJwksFile, 'the key file of the login service').all.length) fail('USAGE', `the key file ${jwksFile} holds no Ed25519 key and no RSA key of 2048 bits or more`);
  if (denylistFile && !fs.existsSync(denylistFile)) fail('USAGE', `the list of refused logins ${denylistFile} is not there, so a refused login would pass. Check the path; if nobody was refused yet, make an empty file with this name`);
  if (denylistFile) checked(denylistFile, loadJtiDenylistFile, 'the list of refused logins');
  return new HotReloadAuthState({ jwksFile, denylistFile: denylistFile || null, issuer, audience, strict: true, clock });
}

/**
 * Zero-restart mtime-based hot-reloading auth state for JWKS + jti denylist files.
 */
export class HotReloadAuthState {
  constructor({ jwksFile = null, denylistFile = null, issuer = null, audience = null, skewSecs = 30, strict = false, clock = Date.now } = {}) {
    this.jwksFile = jwksFile;
    this.denylistFile = denylistFile;
    this.issuer = issuer;
    this.audience = audience;
    this.skewSecs = skewSecs;
    this.strict = strict;
    this.clock = clock;
    this._jwksMtime = -1;
    this._denyMtime = -1;
    this._jwks = { byKid: new Map(), all: [] };
    this._denylist = new Set();
    this.reloadIfChanged();
  }

  reloadIfChanged() {
    if (this.jwksFile) {
      try {
        const st = fs.statSync(this.jwksFile);
        if (st.mtimeMs !== this._jwksMtime) {
          this._jwks = loadJwksFile(this.jwksFile);
          this._jwksMtime = st.mtimeMs;
        }
      } catch {
        // Keep last known good key set on transient read error
      }
    }
    if (this.denylistFile) {
      try {
        const st = fs.statSync(this.denylistFile);
        if (st.mtimeMs !== this._denyMtime) {
          this._denylist = loadJtiDenylistFile(this.denylistFile);
          this._denyMtime = st.mtimeMs;
        }
      } catch {
        // Keep last known good denylist on transient read error
      }
    }
  }

  verifyBearer(authHeader) {
    this.reloadIfChanged();
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return { ok: false, reason: 'missing_bearer_token' };
    }
    const token = authHeader.slice(7).trim();
    return verifyEdDsaJwt(token, {
      jwks: this._jwks,
      denylist: this._denylist,
      issuer: this.issuer,
      audience: this.audience,
      skewSecs: this.skewSecs,
      strict: this.strict,
      clock: this.clock,
    });
  }
}
