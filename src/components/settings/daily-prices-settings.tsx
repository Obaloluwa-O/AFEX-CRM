'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface DailyPricesConfig {
  gmail_email: string | null;
  gmail_connected_at: string | null;
  subject_keyword: string;
  sender_filter: string;
  schedule_enabled: boolean;
  schedule_days: number[];
  schedule_time: string;
  cutoff_time: string;
  retry_interval_minutes: number;
  entity_ids: string[];
  tag_ids: string[];
  contact_ids: string[];
  opt_in_tag_id: string | null;
  closed_window_mode: 'skip' | 'template';
  template_id: string | null;
  paused: boolean;
}

interface DailyPricesRun {
  id: string;
  run_date: string;
  price_date: string | null;
  prices_count: number;
  sent_count: number;
  skipped_count: number;
  failed_count: number;
  status: string;
  failed_contact_ids: string[];
  created_at: string;
}

interface PreviewData {
  price_date: string | null;
  prices_count: number;
  preview_text: string;
  total_recipients: number;
  open_window_count: number;
  closed_window_count: number;
  estimated_cost_usd: number;
  already_sent_for_date: boolean;
}

const DAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

export function DailyPricesSettings() {
  const { accountId, canEditSettings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  const [config, setConfig] = useState<DailyPricesConfig | null>(null);
  const [runs, setRuns] = useState<DailyPricesRun[]>([]);
  const [preview, setPreview] = useState<PreviewData | null>(null);

  const [entities, setEntities] = useState<Array<{ id: string; name: string }>>([]);
  const [tags, setTags] = useState<Array<{ id: string; name: string }>>([]);
  const [contacts, setContacts] = useState<Array<{ id: string; name: string; phone: string }>>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [testContactId, setTestContactId] = useState('');

  const loadAll = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const supabase = createClient();
      const [cfgRes, prevRes, entRes, tagRes, conRes] = await Promise.all([
        fetch('/api/daily-prices/config', { cache: 'no-store' }),
        fetch('/api/daily-prices/preview', { cache: 'no-store' }),
        supabase.from('entities').select('id, name').eq('account_id', accountId).order('sort_order'),
        supabase.from('tags').select('id, name').eq('account_id', accountId).order('name'),
        supabase.from('contacts').select('id, name, phone').eq('account_id', accountId).order('name').limit(200),
      ]);

      if (cfgRes.ok) {
        const d = await cfgRes.json();
        setConfig(d.config);
        setRuns(d.runs ?? []);
      }
      if (prevRes.ok) {
        setPreview(await prevRes.json());
      }
      if (!entRes.error && entRes.data) setEntities(entRes.data);
      if (!tagRes.error && tagRes.data) setTags(tagRes.data);
      if (!conRes.error && conRes.data) {
        setContacts(conRes.data);
        if (conRes.data.length > 0 && !testContactId) {
          setTestContactId(conRes.data[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [accountId, testContactId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!accountId) return;
    const q = contactSearch.trim();
    const timer = setTimeout(async () => {
      const supabase = createClient();
      let query = supabase
        .from('contacts')
        .select('id, name, phone')
        .eq('account_id', accountId)
        .order('name')
        .limit(50);
      if (q) {
        query = query.or(`name.ilike.%${q}%,phone.ilike.%${q}%`);
      }
      const { data } = await query;
      if (data) setContacts(data);
    }, 200);
    return () => clearTimeout(timer);
  }, [accountId, contactSearch]);

  async function saveConfig(patch: Partial<DailyPricesConfig>) {
    if (!config) return;
    const next = { ...config, ...patch };
    setConfig(next);
    setSaving(true);
    try {
      const res = await fetch('/api/daily-prices/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        toast.error('Failed to save Daily Prices settings');
        return;
      }
      toast.success('Settings saved');
      const prevRes = await fetch('/api/daily-prices/preview', { cache: 'no-store' });
      if (prevRes.ok) setPreview(await prevRes.json());
    } finally {
      setSaving(false);
    }
  }

  async function handleDisconnectGmail() {
    const res = await fetch('/api/daily-prices/config', { method: 'DELETE' });
    if (res.ok) {
      toast.success('Gmail disconnected');
      void loadAll();
    } else {
      toast.error('Failed to disconnect Gmail');
    }
  }

  async function handleSendTest() {
    if (!testContactId) {
      toast.error('Select a contact for test send');
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/daily-prices/send-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ test_contact_id: testContactId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Test send failed');
        return;
      }
      toast.success('Test message sent!');
    } finally {
      setSending(false);
    }
  }

  async function handleSendNow(confirmResend = false) {
    if (!preview) return;
    if (!confirmResend) {
      const ok = window.confirm(
        `Send Daily Prices (${preview.price_date ?? 'latest'}) to ${preview.open_window_count} open-window recipients?` +
          (preview.closed_window_count > 0
            ? ` (${preview.closed_window_count} closed-window, est. cost $${preview.estimated_cost_usd})`
            : ''),
      );
      if (!ok) return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/daily-prices/send-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm_resend: confirmResend }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.requires_confirm) {
        const force = window.confirm(
          `${data.error}\n\nDo you want to resend anyway?`,
        );
        if (force) void handleSendNow(true);
        return;
      }
      if (!res.ok) {
        toast.error(data.error || 'Send failed');
        return;
      }
      toast.success(`Sent: ${data.sent}, Skipped: ${data.skipped}, Failed: ${data.failed}`);
      void loadAll();
    } finally {
      setSending(false);
    }
  }

  async function handleRetry(runId: string) {
    setSending(true);
    try {
      const res = await fetch('/api/daily-prices/send-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retry_run_id: runId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Retry failed');
        return;
      }
      toast.success(`Retry complete — Sent: ${data.sent}, Failed: ${data.failed}`);
      void loadAll();
    } finally {
      setSending(false);
    }
  }

  if (!canEditSettings) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
        Only Admins and Owners can access Daily Prices settings.
      </div>
    );
  }

  if (loading || !config) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading Daily Prices settings...
      </div>
    );
  }

  const filteredContacts = contacts.filter(
    (c) =>
      !contactSearch.trim() ||
      c.name?.toLowerCase().includes(contactSearch.toLowerCase()) ||
      c.phone?.includes(contactSearch),
  );

  return (
    <div className="space-y-6">
      {/* Safety Pause Banner */}
      <div className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          {config.paused ? (
            <PauseCircle className="size-5 text-amber-400" />
          ) : (
            <PlayCircle className="size-5 text-emerald-400" />
          )}
          <div>
            <p className="text-sm font-medium text-foreground">
              {config.paused ? 'Daily Prices sending is paused' : 'Daily Prices sending is active'}
            </p>
            <p className="text-xs text-muted-foreground">
              Duplicate price dates are blocked automatically unless you confirm a resend.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => void saveConfig({ paused: !config.paused })}
        >
          {config.paused ? 'Resume' : 'Pause'}
        </Button>
      </div>

      {/* 1. Source (Gmail OAuth) */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="size-4 text-primary" />
            <h3 className="text-sm font-medium text-foreground">1. Email Source</h3>
          </div>
          {config.gmail_email ? (
            <div className="flex items-center gap-2">
              <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
                <CheckCircle2 className="size-3 mr-1" />
                {config.gmail_email}
              </Badge>
              <Button variant="outline" size="sm" onClick={handleDisconnectGmail}>
                Disconnect
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={() => {
                window.location.href = '/api/daily-prices/oauth/start';
              }}
            >
              Connect Gmail
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">
              Subject keyword
            </label>
            <input
              type="text"
              value={config.subject_keyword}
              onChange={(e) => setConfig({ ...config, subject_keyword: e.target.value })}
              onBlur={() => void saveConfig({ subject_keyword: config.subject_keyword })}
              className="w-full rounded-md border border-border bg-muted px-3 py-1.5 text-sm text-foreground"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-1">
              Sender filter (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. ooluokun@africaexchange.com"
              value={config.sender_filter ?? ''}
              onChange={(e) => setConfig({ ...config, sender_filter: e.target.value })}
              onBlur={() => void saveConfig({ sender_filter: config.sender_filter })}
              className="w-full rounded-md border border-border bg-muted px-3 py-1.5 text-sm text-foreground"
            />
          </div>
        </div>
      </div>

      {/* 2. Schedule (Africa/Lagos) */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-primary" />
            <h3 className="text-sm font-medium text-foreground">
              2. Schedule (Africa/Lagos)
            </h3>
          </div>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={config.schedule_enabled}
              onChange={(e) => void saveConfig({ schedule_enabled: e.target.checked })}
              className="accent-primary"
            />
            Enabled
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => {
            const active = config.schedule_days.includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                onClick={() => {
                  const next = active
                    ? config.schedule_days.filter((x) => x !== d.value)
                    : [...config.schedule_days, d.value];
                  void saveConfig({ schedule_days: next });
                }}
                className={`rounded-md border px-2.5 py-1 text-xs ${
                  active
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-muted text-muted-foreground'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">
              Run time (Africa/Lagos)
            </label>
            <input
              type="time"
              value={config.schedule_time}
              onChange={(e) => void saveConfig({ schedule_time: e.target.value })}
              className="w-full rounded-md border border-border bg-muted px-3 py-1.5 text-sm text-foreground"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-1">
              Cut-off time (stop retrying if no email)
            </label>
            <input
              type="time"
              value={config.cutoff_time}
              onChange={(e) => void saveConfig({ cutoff_time: e.target.value })}
              className="w-full rounded-md border border-border bg-muted px-3 py-1.5 text-sm text-foreground"
            />
          </div>
        </div>
      </div>

      {/* 3. Recipients */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="size-4 text-primary" />
          <h3 className="text-sm font-medium text-foreground">3. Recipients</h3>
        </div>

        <div>
          <label className="text-xs text-muted-foreground block mb-1.5">Entities</label>
          <div className="flex flex-wrap gap-2">
            {entities.map((ent) => {
              const checked = config.entity_ids.includes(ent.id);
              return (
                <button
                  key={ent.id}
                  type="button"
                  onClick={() => {
                    const next = checked
                      ? config.entity_ids.filter((x) => x !== ent.id)
                      : [...config.entity_ids, ent.id];
                    void saveConfig({ entity_ids: next });
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs ${
                    checked
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {ent.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs text-muted-foreground block mb-1.5">Tags</label>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => {
              const checked = config.tag_ids.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => {
                    const next = checked
                      ? config.tag_ids.filter((x) => x !== tag.id)
                      : [...config.tag_ids, tag.id];
                    void saveConfig({ tag_ids: next });
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs ${
                    checked
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {tag.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs text-muted-foreground block mb-1">
            Opt-in tag (optional — only send to contacts with this tag)
          </label>
          <select
            value={config.opt_in_tag_id ?? ''}
            onChange={(e) => void saveConfig({ opt_in_tag_id: e.target.value || null })}
            className="w-full rounded-md border border-border bg-muted px-3 py-1.5 text-sm text-foreground"
          >
            <option value="">No opt-in tag filter</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs text-muted-foreground block mb-1">
            Specific contacts ({config.contact_ids.length} selected)
          </label>
          <input
            type="text"
            placeholder="Search contacts..."
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            className="w-full rounded-md border border-border bg-muted px-3 py-1.5 text-sm text-foreground mb-2"
          />
          <div className="max-h-36 overflow-y-auto rounded-md border border-border bg-muted/40 p-2 space-y-1">
            {filteredContacts.slice(0, 30).map((c) => {
              const checked = config.contact_ids.includes(c.id);
              return (
                <label
                  key={c.id}
                  className="flex items-center gap-2 text-xs text-foreground cursor-pointer py-0.5"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const next = checked
                        ? config.contact_ids.filter((x) => x !== c.id)
                        : [...config.contact_ids, c.id];
                      void saveConfig({ contact_ids: next });
                    }}
                    className="accent-primary"
                  />
                  <span>{c.name || c.phone}</span>
                  <span className="text-muted-foreground">{c.phone}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Closed-window handling & Preview */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-4">
        <h3 className="text-sm font-medium text-foreground">
          4. Closed-Window Handling & Preview
        </h3>

        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="radio"
              checked={config.closed_window_mode === 'skip'}
              onChange={() => void saveConfig({ closed_window_mode: 'skip' })}
            />
            Skip closed-window contacts (Free)
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="radio"
              checked={config.closed_window_mode === 'template'}
              onChange={() => void saveConfig({ closed_window_mode: 'template' })}
            />
            Send approved template to closed-window contacts
          </label>
        </div>

        {preview && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-md border border-border bg-muted/40 p-2.5">
              <div className="text-muted-foreground">Open window</div>
              <div className="text-base font-semibold text-emerald-400">
                {preview.open_window_count}
              </div>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-2.5">
              <div className="text-muted-foreground">Closed window</div>
              <div className="text-base font-semibold text-amber-400">
                {preview.closed_window_count}
              </div>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-2.5">
              <div className="text-muted-foreground">Latest date</div>
              <div className="text-base font-semibold text-foreground">
                {preview.price_date ?? 'None'}
              </div>
            </div>
          </div>
        )}

        {preview?.preview_text && (
          <pre className="whitespace-pre-wrap rounded-md border border-border bg-muted/60 p-3 text-xs text-foreground font-sans">
            {preview.preview_text}
          </pre>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <select
            value={testContactId}
            onChange={(e) => setTestContactId(e.target.value)}
            className="rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs text-foreground"
          >
            {contacts.slice(0, 30).map((c) => (
              <option key={c.id} value={c.id}>
                Test: {c.name || c.phone}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            disabled={sending}
            onClick={() => void handleSendTest()}
          >
            Send test to me
          </Button>
          <Button
            size="sm"
            disabled={sending || config.paused}
            onClick={() => void handleSendNow(false)}
          >
            <Send className="size-3.5 mr-1.5" />
            Send now
          </Button>
        </div>
      </div>

      {/* 5. History Table */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-3">
        <h3 className="text-sm font-medium text-foreground">5. Send History</h3>
        {runs.length === 0 ? (
          <p className="text-xs text-muted-foreground">No runs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Price date</th>
                  <th className="py-2 pr-3">Prices</th>
                  <th className="py-2 pr-3">Sent</th>
                  <th className="py-2 pr-3">Skipped</th>
                  <th className="py-2 pr-3">Failed</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3">{r.run_date}</td>
                    <td className="py-2 pr-3">{r.price_date ?? '—'}</td>
                    <td className="py-2 pr-3">{r.prices_count}</td>
                    <td className="py-2 pr-3 text-emerald-400">{r.sent_count}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{r.skipped_count}</td>
                    <td className="py-2 pr-3 text-red-400">{r.failed_count}</td>
                    <td className="py-2 pr-3">
                      <Badge variant="outline" className="text-[10px]">
                        {r.status}
                      </Badge>
                    </td>
                    <td className="py-2">
                      {r.failed_count > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={sending}
                          onClick={() => void handleRetry(r.id)}
                          className="h-6 px-2 text-[10px]"
                        >
                          <RefreshCw className="size-3 mr-1" />
                          Retry failed
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
