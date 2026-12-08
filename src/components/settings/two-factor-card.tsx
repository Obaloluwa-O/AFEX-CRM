'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';

import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

/**
 * Two-factor authentication (TOTP) card for Settings → Login & security.
 * Lets users turn 2FA on (QR enroll + 6-digit verify) or off (unenroll).
 */
export function TwoFactorCard() {
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [verifiedFactor, setVerifiedFactor] = useState<TotpFactor | null>(null);

  // Enrollment state
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');

  const loadFactors = useCallback(async () => {
    const { data, error } = await supabase.auth.mfa.listFactors();
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const verified = (data?.totp ?? []).find((f) => f.status === 'verified') ?? null;
    setVerifiedFactor(verified);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (cancelled) return;
      setLoading(false);
      if (error) {
        toast.error(error.message);
        return;
      }
      const verified = (data?.totp ?? []).find((f) => f.status === 'verified') ?? null;
      setVerifiedFactor(verified);
    });
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const handleStartEnroll = async () => {
    setBusy(true);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'AFEX CRM',
    });
    setBusy(false);

    if (error || !data) {
      toast.error(error?.message ?? 'Failed to start 2FA setup');
      return;
    }

    setEnrollingId(data.id);
    setQrCode(data.totp.qr_code);
    setSecret(data.totp.secret);
    setCode('');
  };

  const handleVerifyEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollingId || !code.trim()) return;

    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrollingId,
      code: code.trim(),
    });
    setBusy(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success('Two-factor authentication enabled');
    setEnrollingId(null);
    setQrCode(null);
    setSecret(null);
    setCode('');
    await loadFactors();
  };

  const handleCancelEnroll = async () => {
    if (enrollingId) {
      await supabase.auth.mfa.unenroll({ factorId: enrollingId });
    }
    setEnrollingId(null);
    setQrCode(null);
    setSecret(null);
    setCode('');
  };

  const handleDisable = async () => {
    if (!verifiedFactor) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({
      factorId: verifiedFactor.id,
    });
    setBusy(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success('Two-factor authentication turned off');
    setVerifiedFactor(null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {verifiedFactor ? (
            <ShieldCheck className="size-4 text-primary" />
          ) : (
            <ShieldOff className="size-4 text-muted-foreground" />
          )}
          Two-factor authentication (2FA)
        </CardTitle>
        <CardDescription>
          {verifiedFactor
            ? 'Your account is protected with an authenticator app.'
            : 'Add an extra layer of security using an authenticator app (Google Authenticator, Authy, etc.).'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Checking 2FA status…
          </div>
        ) : verifiedFactor ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              Enabled
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={handleDisable}
            >
              {busy ? 'Turning off…' : 'Turn off 2FA'}
            </Button>
          </div>
        ) : enrollingId && qrCode ? (
          <form onSubmit={handleVerifyEnroll} className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="w-fit rounded-lg bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrCode} alt="2FA QR code" className="size-36" />
              </div>
              <div className="space-y-2 text-xs text-muted-foreground">
                <p>Scan this QR code with your authenticator app, then enter the 6-digit code below.</p>
                {secret ? (
                  <p className="break-all">
                    Manual key: <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">{secret}</code>
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:max-w-xs">
              <Label htmlFor="mfa-enroll-code">Verification code</Label>
              <Input
                id="mfa-enroll-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>

            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" disabled={busy || code.trim().length < 6}>
                {busy ? 'Verifying…' : 'Verify & turn on'}
              </Button>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={handleCancelEnroll}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <Button type="button" size="sm" disabled={busy} onClick={handleStartEnroll}>
            {busy ? 'Starting…' : 'Turn on 2FA'}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
