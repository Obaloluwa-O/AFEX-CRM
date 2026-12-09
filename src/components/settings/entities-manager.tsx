'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useCan } from '@/hooks/use-can';
import { fetchAccountEntities } from '@/lib/settings/account-catalog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { Entity } from '@/types';
import { SettingsPanelHead } from './settings-panel-head';

const PRESET_COLORS = [
  { name: 'red', value: '#e1261c' },
  { name: 'orange', value: '#f97316' },
  { name: 'amber', value: '#f59e0b' },
  { name: 'emerald', value: '#10b981' },
  { name: 'cyan', value: '#06b6d4' },
  { name: 'blue', value: '#3b82f6' },
  { name: 'charcoal', value: '#54565b' },
  { name: 'pink', value: '#ec4899' },
];

export function EntitiesManager() {
  const t = useTranslations('Settings.entities');
  const tTags = useTranslations('Settings.tagsAndFields');
  const supabase = createClient();
  const { user, accountId, loading: authLoading } = useAuth();
  const canEditSettings = useCan('edit-settings');

  const [loading, setLoading] = useState(true);
  const [entities, setEntities] = useState<Entity[]>([]);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newMenuNumber, setNewMenuNumber] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0].value);
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editMenuNumber, setEditMenuNumber] = useState('');
  const [editColor, setEditColor] = useState(PRESET_COLORS[0].value);
  const [savingEdit, setSavingEdit] = useState(false);

  // Reorder state
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  // Delete dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [entityToDelete, setEntityToDelete] = useState<Entity | null>(null);
  const [affectedContactsCount, setAffectedContactsCount] = useState<number>(0);
  const [countingAffected, setCountingAffected] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !accountId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const list = await fetchAccountEntities(supabase, accountId);
        if (!cancelled) setEntities(list);
      } catch (err) {
        console.error('Failed to fetch entities:', err);
        if (!cancelled) toast.error(t('failedToLoad'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id, accountId]);

  async function reloadEntities(acctId: string) {
    try {
      setEntities(await fetchAccountEntities(supabase, acctId));
    } catch (err) {
      console.error('Failed to reload entities:', err);
      toast.error(t('failedToLoad'));
    }
  }

  function validateEntityInput(
    rawName: string,
    rawMenuNumber: string,
    excludeId?: string,
  ): { name: string; menuNumber: number | null } | null {
    const trimmedName = rawName.trim();
    if (!trimmedName) {
      toast.error(t('nameRequired'));
      return null;
    }

    const nameTaken = entities.some(
      (e) =>
        e.id !== excludeId &&
        e.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (nameTaken) {
      toast.error(t('duplicateName', { name: trimmedName }));
      return null;
    }

    let parsedMenu: number | null = null;
    const trimmedMenu = rawMenuNumber.trim();
    if (trimmedMenu !== '') {
      const n = Number(trimmedMenu);
      if (!Number.isInteger(n) || n < 1) {
        toast.error(t('invalidMenuNumber'));
        return null;
      }
      const menuTaken = entities.some(
        (e) => e.id !== excludeId && e.menu_number === n,
      );
      if (menuTaken) {
        toast.error(t('duplicateMenuNumber', { number: n }));
        return null;
      }
      parsedMenu = n;
    }

    return { name: trimmedName, menuNumber: parsedMenu };
  }

  async function handleCreate() {
    if (!canEditSettings || !accountId) return;
    const validated = validateEntityInput(newName, newMenuNumber);
    if (!validated) return;

    const maxSortOrder = entities.reduce(
      (max, e) => Math.max(max, e.sort_order ?? 0),
      0,
    );

    try {
      setCreating(true);
      const { error } = await supabase.from('entities').insert({
        account_id: accountId,
        name: validated.name,
        description: newDescription.trim() || null,
        color: newColor,
        menu_number: validated.menuNumber,
        sort_order: maxSortOrder + 1,
      });
      if (error) throw error;

      toast.success(t('entityCreated'));
      setNewName('');
      setNewDescription('');
      setNewMenuNumber('');
      setNewColor(PRESET_COLORS[0].value);
      await reloadEntities(accountId);
    } catch (err) {
      console.error('Failed to create entity:', err);
      toast.error(t('failedToCreate'));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(entity: Entity) {
    setEditingId(entity.id);
    setEditName(entity.name);
    setEditDescription(entity.description ?? '');
    setEditMenuNumber(
      entity.menu_number != null ? String(entity.menu_number) : '',
    );
    setEditColor(entity.color || PRESET_COLORS[0].value);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function handleSaveEdit(entityId: string) {
    if (!canEditSettings || !accountId) return;
    const validated = validateEntityInput(editName, editMenuNumber, entityId);
    if (!validated) return;

    try {
      setSavingEdit(true);
      const { error } = await supabase
        .from('entities')
        .update({
          name: validated.name,
          description: editDescription.trim() || null,
          color: editColor,
          menu_number: validated.menuNumber,
        })
        .eq('id', entityId);
      if (error) throw error;

      toast.success(t('entityUpdated'));
      setEditingId(null);
      await reloadEntities(accountId);
    } catch (err) {
      console.error('Failed to update entity:', err);
      toast.error(t('failedToUpdate'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    if (!canEditSettings || !accountId) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= entities.length) return;

    const current = entities[index];
    const neighbor = entities[targetIndex];
    const currentOrder = current.sort_order ?? index + 1;
    const neighborOrder = neighbor.sort_order ?? targetIndex + 1;

    // Ensure distinct sort_order values even if legacy rows shared one
    const nextCurrentOrder =
      currentOrder === neighborOrder ? targetIndex + 1 : neighborOrder;
    const nextNeighborOrder =
      currentOrder === neighborOrder ? index + 1 : currentOrder;

    try {
      setReorderingId(current.id);
      const [resA, resB] = await Promise.all([
        supabase
          .from('entities')
          .update({ sort_order: nextCurrentOrder })
          .eq('id', current.id),
        supabase
          .from('entities')
          .update({ sort_order: nextNeighborOrder })
          .eq('id', neighbor.id),
      ]);
      if (resA.error) throw resA.error;
      if (resB.error) throw resB.error;

      await reloadEntities(accountId);
    } catch (err) {
      console.error('Failed to reorder entities:', err);
      toast.error(t('failedToReorder'));
    } finally {
      setReorderingId(null);
    }
  }

  async function confirmDelete(entity: Entity) {
    setEntityToDelete(entity);
    setAffectedContactsCount(0);
    setDeleteDialogOpen(true);
    setCountingAffected(true);
    try {
      const { count } = await supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('entity_id', entity.id);
      setAffectedContactsCount(count ?? 0);
    } catch {
      setAffectedContactsCount(0);
    } finally {
      setCountingAffected(false);
    }
  }

  async function handleDelete() {
    if (!entityToDelete || !canEditSettings) return;
    try {
      setDeleting(true);
      const { error } = await supabase
        .from('entities')
        .delete()
        .eq('id', entityToDelete.id);
      if (error) throw error;

      toast.success(t('entityDeleted'));
      setEntities((prev) => prev.filter((e) => e.id !== entityToDelete.id));
      setDeleteDialogOpen(false);
      setEntityToDelete(null);
    } catch (err) {
      console.error('Failed to delete entity:', err);
      toast.error(t('failedToDelete'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="max-w-3xl animate-in fade-in-50 space-y-4 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Building2 className="size-4 text-primary" />
            {t('cardTitle')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {t('cardDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : (
            <>
              {entities.length > 0 ? (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {entities.map((entity, idx) => {
                    const isEditing = editingId === entity.id;
                    return (
                      <div key={entity.id} className="p-3">
                        {isEditing ? (
                          <div className="space-y-3">
                            <div className="grid gap-2.5 sm:grid-cols-[1fr_100px]">
                              <Input
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                placeholder={t('namePlaceholder')}
                                maxLength={60}
                                disabled={savingEdit}
                              />
                              <Input
                                type="number"
                                min={1}
                                step={1}
                                value={editMenuNumber}
                                onChange={(e) => setEditMenuNumber(e.target.value)}
                                placeholder={t('menuNumberPlaceholder')}
                                disabled={savingEdit}
                              />
                            </div>
                            <Input
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              placeholder={t('descriptionPlaceholder')}
                              maxLength={120}
                              disabled={savingEdit}
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex gap-1.5">
                                {PRESET_COLORS.map((color) => (
                                  <button
                                    key={color.value}
                                    type="button"
                                    onClick={() => setEditColor(color.value)}
                                    aria-label={t('useColor', {
                                      color: tTags(
                                        `colors.${color.name}` as Parameters<
                                          typeof tTags
                                        >[0],
                                      ),
                                    })}
                                    aria-pressed={editColor === color.value}
                                    className={cn(
                                      'size-6 rounded-md transition-transform hover:scale-110',
                                      editColor === color.value &&
                                        'outline outline-2 outline-offset-2 outline-primary',
                                    )}
                                    style={{ backgroundColor: color.value }}
                                  />
                                ))}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={cancelEdit}
                                  disabled={savingEdit}
                                >
                                  <X className="size-4" />
                                  {t('cancel')}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleSaveEdit(entity.id)}
                                  disabled={savingEdit}
                                >
                                  {savingEdit ? (
                                    <Loader2 className="size-4 animate-spin" />
                                  ) : (
                                    <Check className="size-4" />
                                  )}
                                  {t('save')}
                                </Button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="size-3 shrink-0 rounded-full"
                                style={{
                                  backgroundColor:
                                    entity.color || 'var(--muted-foreground)',
                                }}
                              />
                              {entity.menu_number != null && (
                                <span className="inline-flex shrink-0 items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                                  {t('menuBadge', { number: entity.menu_number })}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground">
                                  {entity.name}
                                </p>
                                {entity.description && (
                                  <p className="truncate text-xs text-muted-foreground">
                                    {entity.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            {canEditSettings && (
                              <div className="flex shrink-0 items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => handleMove(idx, -1)}
                                  disabled={idx === 0 || reorderingId !== null}
                                  aria-label={t('moveUp')}
                                  title={t('moveUp')}
                                >
                                  <ArrowUp className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => handleMove(idx, 1)}
                                  disabled={
                                    idx === entities.length - 1 ||
                                    reorderingId !== null
                                  }
                                  aria-label={t('moveDown')}
                                  title={t('moveDown')}
                                >
                                  <ArrowDown className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => startEdit(entity)}
                                  aria-label={t('edit')}
                                  title={t('edit')}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => confirmDelete(entity)}
                                  aria-label={t('delete')}
                                  title={t('delete')}
                                  className="text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t('empty')}</p>
              )}

              {canEditSettings ? (
                <div className="space-y-3 rounded-lg border border-dashed border-border p-3">
                  <div className="grid gap-2.5 sm:grid-cols-[1fr_110px]">
                    <Input
                      placeholder={t('namePlaceholder')}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreate();
                      }}
                      disabled={creating}
                      maxLength={60}
                    />
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      placeholder={t('menuNumberPlaceholder')}
                      value={newMenuNumber}
                      onChange={(e) => setNewMenuNumber(e.target.value)}
                      disabled={creating}
                    />
                  </div>
                  <Input
                    placeholder={t('descriptionPlaceholder')}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    disabled={creating}
                    maxLength={120}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex gap-1.5">
                      {PRESET_COLORS.map((color) => (
                        <button
                          key={color.value}
                          type="button"
                          onClick={() => setNewColor(color.value)}
                          aria-label={t('useColor', {
                            color: tTags(
                              `colors.${color.name}` as Parameters<
                                typeof tTags
                              >[0],
                            ),
                          })}
                          aria-pressed={newColor === color.value}
                          className={cn(
                            'size-6 rounded-md transition-transform hover:scale-110',
                            newColor === color.value &&
                              'outline outline-2 outline-offset-2 outline-primary',
                          )}
                          style={{ backgroundColor: color.value }}
                        />
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCreate}
                      disabled={creating || !newName.trim()}
                    >
                      {creating ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Plus className="size-4" />
                      )}
                      {t('addEntity')}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('adminOnlyHint')}
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Delete confirmation */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {entityToDelete
                ? t('deleteConfirmTitle', { name: entityToDelete.name })
                : null}
            </DialogTitle>
            <DialogDescription>
              {countingAffected ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-3.5 animate-spin" />
                  {t('loading')}
                </span>
              ) : affectedContactsCount === 0 ? (
                t('deleteConfirmDescZero')
              ) : (
                t('deleteConfirmDescCount', { count: affectedContactsCount })
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleting}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting || countingAffected}
            >
              {deleting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t('deleting')}
                </>
              ) : (
                t('deleteEntityBtn')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
