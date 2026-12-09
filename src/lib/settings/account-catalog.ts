import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllPages } from '@/lib/supabase/paged-query';
import type { Entity, MessageTemplate, Tag } from '@/types';

export function fetchAccountTemplates(
  db: SupabaseClient,
  accountId: string,
): Promise<MessageTemplate[]> {
  return fetchAllPages<MessageTemplate>((from, to) =>
    db
      .from('message_templates')
      .select('*')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to),
  );
}

export function fetchAccountTags(
  db: SupabaseClient,
  accountId: string,
): Promise<Tag[]> {
  return fetchAllPages<Tag>((from, to) =>
    db
      .from('tags')
      .select('*')
      .eq('account_id', accountId)
      .order('created_at', { ascending: true })
      .order('id')
      .range(from, to),
  );
}

export function fetchAccountEntities(
  db: SupabaseClient,
  accountId: string,
): Promise<Entity[]> {
  return fetchAllPages<Entity>((from, to) =>
    db
      .from('entities')
      .select('*')
      .eq('account_id', accountId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .order('id')
      .range(from, to),
  );
}
