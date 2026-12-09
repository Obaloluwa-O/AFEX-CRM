-- ============================================================
-- 062_entities.sql
--
-- Introduces account-scoped `entities` (e.g. AFTL, Exchange, General)
-- and links each contact to at most one entity via `contacts.entity_id`.
-- Idempotent — safe to re-run in the Supabase SQL Editor.
-- ============================================================

-- 1. Entities table
CREATE TABLE IF NOT EXISTS public.entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT,
  menu_number INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes & per-account uniqueness
CREATE INDEX IF NOT EXISTS idx_entities_account
  ON public.entities(account_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_entities_account_name_unique
  ON public.entities(account_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS idx_entities_account_menu_number_unique
  ON public.entities(account_id, menu_number)
  WHERE menu_number IS NOT NULL;

-- 2. Contact → Entity foreign key (existing contacts remain NULL)
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS entity_id UUID REFERENCES public.entities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_contacts_entity
  ON public.contacts(entity_id);

-- 3. Table privileges & RLS (matching tags: members read, admins+ manage)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.entities TO authenticated;
GRANT ALL ON TABLE public.entities TO service_role;

ALTER TABLE public.entities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS entities_select ON public.entities;
CREATE POLICY entities_select ON public.entities
  FOR SELECT USING (is_account_member(account_id));

DROP POLICY IF EXISTS entities_insert ON public.entities;
CREATE POLICY entities_insert ON public.entities
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS entities_update ON public.entities;
CREATE POLICY entities_update ON public.entities
  FOR UPDATE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS entities_delete ON public.entities;
CREATE POLICY entities_delete ON public.entities
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- 4. Seed default entities for every existing account
INSERT INTO public.entities (account_id, name, description, color, menu_number, sort_order)
SELECT a.id, v.name, v.description, v.color, v.menu_number, v.sort_order
FROM public.accounts a
CROSS JOIN (
  VALUES
    ('AFTL', 'Operations', '#e1261c', 1, 1),
    ('Exchange', 'Virtual marketplace', '#3b82f6', 2, 2),
    ('General', 'Combination of both', '#10b981', 3, 3)
) AS v(name, description, color, menu_number, sort_order)
ON CONFLICT DO NOTHING;

-- 5. Seed default entities for every newly created account
CREATE OR REPLACE FUNCTION public.seed_default_entities_for_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.entities (account_id, name, description, color, menu_number, sort_order)
  VALUES
    (NEW.id, 'AFTL', 'Operations', '#e1261c', 1, 1),
    (NEW.id, 'Exchange', 'Virtual marketplace', '#3b82f6', 2, 2),
    (NEW.id, 'General', 'Combination of both', '#10b981', 3, 3)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.seed_default_entities_for_account() OWNER TO postgres;

DROP TRIGGER IF EXISTS on_account_created_seed_entities ON public.accounts;
CREATE TRIGGER on_account_created_seed_entities
  AFTER INSERT ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.seed_default_entities_for_account();

-- 6. Extend filter_contacts_by_tags with optional entity filtering
DROP FUNCTION IF EXISTS public.filter_contacts_by_tags(UUID[], TEXT, INT, INT);
DROP FUNCTION IF EXISTS public.filter_contacts_by_tags(UUID[], TEXT, INT, INT, UUID, BOOLEAN);

CREATE OR REPLACE FUNCTION public.filter_contacts_by_tags(
  p_tag_ids UUID[],
  p_search TEXT DEFAULT NULL,
  p_limit INT DEFAULT 25,
  p_offset INT DEFAULT 0,
  p_entity_id UUID DEFAULT NULL,
  p_entity_unassigned BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (contact contacts, total_count BIGINT)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH matched AS (
    SELECT DISTINCT c.id, c.created_at
    FROM contacts c
    JOIN contact_tags ct ON ct.contact_id = c.id
    WHERE ct.tag_id = ANY(p_tag_ids)
      AND (
        p_search IS NULL
        OR c.name ILIKE '%' || p_search || '%'
        OR c.phone ILIKE '%' || p_search || '%'
        OR c.email ILIKE '%' || p_search || '%'
      )
      AND (
        (NOT p_entity_unassigned AND p_entity_id IS NULL)
        OR (p_entity_unassigned AND c.entity_id IS NULL)
        OR (NOT p_entity_unassigned AND p_entity_id IS NOT NULL AND c.entity_id = p_entity_id)
      )
  ),
  page AS (
    SELECT id, count(*) OVER() AS total_count
    FROM matched
    ORDER BY created_at DESC, id
    LIMIT p_limit OFFSET p_offset
  )
  SELECT c AS contact, page.total_count
  FROM page
  JOIN contacts c ON c.id = page.id
  ORDER BY c.created_at DESC, c.id;
$$;

ALTER FUNCTION public.filter_contacts_by_tags(UUID[], TEXT, INT, INT, UUID, BOOLEAN) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.filter_contacts_by_tags(UUID[], TEXT, INT, INT, UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.filter_contacts_by_tags(UUID[], TEXT, INT, INT, UUID, BOOLEAN) TO authenticated;
