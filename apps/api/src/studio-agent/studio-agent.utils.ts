import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

export interface RequestActorUser {
  id?: string;
  userId?: string;
  role?: string;
  username?: string;
  fullName?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: RequestActorUser;
  agentToken?: {
    tokenId?: string;
    scopes?: string[];
  };
}

export function extractActorFromRequest(req: AuthenticatedRequest): {
  userId: string;
  role: string;
  username?: string;
  fullName?: string;
} {
  const userId = String(req.user?.userId ?? req.user?.id ?? '').trim();
  if (!userId) {
    throw new UnauthorizedException('شناسه کاربر معتبر نیست.');
  }
  return {
    userId,
    role: String(req.user?.role ?? ''),
    username: req.user?.username,
    fullName: req.user?.fullName,
  };
}

export function safeParseJsonRecord(
  raw: string,
): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractToolErrorPayload(err: unknown): {
  error: true;
  message: string;
  code?: string;
  serverRevision?: number;
} {
  const errObj =
    err && typeof err === 'object' ? (err as Record<string, unknown>) : {};
  const respObj =
    errObj.response && typeof errObj.response === 'object'
      ? (errObj.response as Record<string, unknown>)
      : {};
  const message =
    (typeof respObj.message === 'string' && respObj.message) ||
    (typeof errObj.message === 'string' && errObj.message) ||
    'خطا در اجرای ابزار استودیو';
  return {
    error: true,
    message,
    ...(typeof respObj.code === 'string' ? { code: respObj.code } : {}),
    ...(typeof respObj.serverRevision === 'number'
      ? { serverRevision: respObj.serverRevision }
      : {}),
  };
}
