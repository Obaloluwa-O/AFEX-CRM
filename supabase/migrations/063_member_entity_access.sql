-- ============================================================
-- 063_member_entity_access.sql
--
-- Introduces per-member entity access for Agents, permission
-- audit logging, and database-level RLS enforcement across
-- contacts, conversations, messages, notes, tags, and deals.
-- Idempotent — safe to re-run in the Supabase SQL Editor.
-- ============================================================

-- 1. Member Entity Access table
CREATE TABLE IF NOT EXISTS public.member_entity_access (
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_id UUID NOT NULL REFERENCES public.entities(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_member_entity_access_account_user
  ON public.member_entity_access(account_id, user_id);

CREATE INDEX IF NOT EXISTS idx_member_entity_access_entity
  ON public.member_entity_access(entity_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.member_entity_access TO authenticated;
GRANT ALL ON TABLE public.member_entity_access TO service_role;

ALTER TABLE public.member_entity_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_entity_access_select ON public.member_entity_access;
CREATE POLICY member_entity_access_select ON public.member_entity_access
  FOR SELECT USING (is_account_member(account_id));

DROP POLICY IF EXISTS member_entity_access_insert ON public.member_entity_access;
CREATE POLICY member_entity_access_insert ON public.member_entity_access
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS member_entity_access_update ON public.member_entity_access;
CREATE POLICY member_entity_access_update ON public.member_entity_access
  FOR UPDATE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS member_entity_access_delete ON public.member_entity_access;
CREATE POLICY member_entity_access_delete ON public.member_entity_access
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- 2. Member Permission Audit table
CREATE TABLE IF NOT EXISTS public.member_permission_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_permission_audit_account_created
  ON public.member_permission_audit(account_id, created_at DESC);

GRANT SELECT, INSERT ON TABLE public.member_permission_audit TO authenticated;
GRANT ALL ON TABLE public.member_permission_audit TO service_role;

ALTER TABLE public.member_permission_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_permission_audit_select ON public.member_permission_audit;
CREATE POLICY member_permission_audit_select ON public.member_permission_audit
  FOR SELECT USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS member_permission_audit_insert ON public.member_permission_audit;
CREATE POLICY member_permission_audit_insert ON public.member_permission_audit
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));

-- 3. Helper function: can_access_contact_entity(account_id, entity_id)
--    - Owner / Admin: all contacts, including unassigned (NULL entity_id)
--    - Viewer: all contacts with an assigned entity (read-only)
--    - Agent: only contacts whose entity_id is in member_entity_access
CREATE OR REPLACE FUNCTION public.can_access_contact_entity(
  p_account_id UUID,
  p_entity_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND p.account_id = p_account_id
      AND (
        p.account_role IN ('owner', 'admin')
        OR (p.account_role = 'viewer' AND p_entity_id IS NOT NULL)
        OR (
          p.account_role = 'agent'
          AND p_entity_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.member_entity_access mea
            WHERE mea.user_id = auth.uid()
              AND mea.account_id = p_account_id
              AND mea.entity_id = p_entity_id
          )
        )
      )
  );
$$;

ALTER FUNCTION public.can_access_contact_entity(UUID, UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.can_access_contact_entity(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_contact_entity(UUID, UUID) TO authenticated, service_role;

-- 4. Update RLS policies on contact-scoped tables

-- contacts
DROP POLICY IF EXISTS contacts_select ON public.contacts;
CREATE POLICY contacts_select ON public.contacts
  FOR SELECT USING (can_access_contact_entity(account_id, entity_id));

DROP POLICY IF EXISTS contacts_insert ON public.contacts;
CREATE POLICY contacts_insert ON public.contacts
  FOR INSERT WITH CHECK (
    is_account_member(account_id, 'agent')
    AND can_access_contact_entity(account_id, entity_id)
  );

DROP POLICY IF EXISTS contacts_update ON public.contacts;
CREATE POLICY contacts_update ON public.contacts
  FOR UPDATE USING (
    is_account_member(account_id, 'agent')
    AND can_access_contact_entity(account_id, entity_id)
  );

DROP POLICY IF EXISTS contacts_delete ON public.contacts;
CREATE POLICY contacts_delete ON public.contacts
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- conversations
DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations
  FOR SELECT USING (
    is_account_member(account_id)
    AND EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = conversations.contact_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS conversations_insert ON public.conversations;
CREATE POLICY conversations_insert ON public.conversations
  FOR INSERT WITH CHECK (
    is_account_member(account_id, 'agent')
    AND EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = conversations.contact_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS conversations_update ON public.conversations;
CREATE POLICY conversations_update ON public.conversations
  FOR UPDATE USING (
    is_account_member(account_id, 'agent')
    AND EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = conversations.contact_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS conversations_delete ON public.conversations;
CREATE POLICY conversations_delete ON public.conversations
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- messages
DROP POLICY IF EXISTS messages_select ON public.messages;
CREATE POLICY messages_select ON public.messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.conversations conv
      JOIN public.contacts c ON c.id = conv.contact_id
      WHERE conv.id = messages.conversation_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.conversations conv
      JOIN public.contacts c ON c.id = conv.contact_id
      WHERE conv.id = messages.conversation_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM public.conversations conv
      JOIN public.contacts c ON c.id = conv.contact_id
      WHERE conv.id = messages.conversation_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

-- contact_notes
DROP POLICY IF EXISTS contact_notes_select ON public.contact_notes;
CREATE POLICY contact_notes_select ON public.contact_notes
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_notes.contact_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS contact_notes_insert ON public.contact_notes;
CREATE POLICY contact_notes_insert ON public.contact_notes
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_notes.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS contact_notes_update ON public.contact_notes;
CREATE POLICY contact_notes_update ON public.contact_notes
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_notes.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS contact_notes_delete ON public.contact_notes;
CREATE POLICY contact_notes_delete ON public.contact_notes
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_notes.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

-- contact_tags
DROP POLICY IF EXISTS contact_tags_select ON public.contact_tags;
CREATE POLICY contact_tags_select ON public.contact_tags
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_tags.contact_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS contact_tags_insert ON public.contact_tags;
CREATE POLICY contact_tags_insert ON public.contact_tags
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_tags.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS contact_tags_delete ON public.contact_tags;
CREATE POLICY contact_tags_delete ON public.contact_tags
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = contact_tags.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

-- deals
DROP POLICY IF EXISTS deals_select ON public.deals;
CREATE POLICY deals_select ON public.deals
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = deals.contact_id
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS deals_insert ON public.deals;
CREATE POLICY deals_insert ON public.deals
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = deals.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS deals_update ON public.deals;
CREATE POLICY deals_update ON public.deals
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = deals.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

DROP POLICY IF EXISTS deals_delete ON public.deals;
CREATE POLICY deals_delete ON public.deals
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.contacts c
      WHERE c.id = deals.contact_id
        AND is_account_member(c.account_id, 'agent')
        AND can_access_contact_entity(c.account_id, c.entity_id)
    )
  );

-- 5. RPC: set_member_entity_access(p_user_id, p_entity_ids)
CREATE OR REPLACE FUNCTION public.set_member_entity_access(
  p_user_id UUID,
  p_entity_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_account_id UUID;
  v_target_account_id UUID;
  v_target_role account_role_enum;
  v_valid_count INT;
  v_old_entities UUID[];
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF v_caller_id = p_user_id THEN
    RAISE EXCEPTION 'Cannot change your own entity access' USING ERRCODE = '42501';
  END IF;

  SELECT account_id INTO v_account_id
  FROM public.profiles
  WHERE user_id = v_caller_id;

  IF v_account_id IS NULL OR NOT is_account_member(v_account_id, 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT account_id, account_role INTO v_target_account_id, v_target_role
  FROM public.profiles
  WHERE user_id = p_user_id;

  IF v_target_account_id IS NULL OR v_target_account_id <> v_account_id THEN
    RAISE EXCEPTION 'Member not found in your account' USING ERRCODE = '42501';
  END IF;

  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'Cannot modify owner entity access' USING ERRCODE = '42501';
  END IF;

  -- Validate all entity IDs belong to this account
  IF p_entity_ids IS NOT NULL AND array_length(p_entity_ids, 1) > 0 THEN
    SELECT count(*) INTO v_valid_count
    FROM public.entities e
    WHERE e.account_id = v_account_id
      AND e.id = ANY(p_entity_ids);

    IF v_valid_count <> (SELECT count(DISTINCT x) FROM unnest(p_entity_ids) AS x) THEN
      RAISE EXCEPTION 'Invalid entity ID for this account' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT COALESCE(array_agg(entity_id ORDER BY entity_id), '{}')
  INTO v_old_entities
  FROM public.member_entity_access
  WHERE account_id = v_account_id AND user_id = p_user_id;

  DELETE FROM public.member_entity_access
  WHERE account_id = v_account_id AND user_id = p_user_id;

  IF p_entity_ids IS NOT NULL AND array_length(p_entity_ids, 1) > 0 THEN
    INSERT INTO public.member_entity_access (account_id, user_id, entity_id)
    SELECT DISTINCT v_account_id, p_user_id, x
    FROM unnest(p_entity_ids) AS x
    ON CONFLICT DO NOTHING;
  END IF;

  INSERT INTO public.member_permission_audit (
    account_id,
    target_user_id,
    actor_user_id,
    action,
    details
  ) VALUES (
    v_account_id,
    p_user_id,
    v_caller_id,
    'entity_access_changed',
    jsonb_build_object(
      'previous_entity_ids', v_old_entities,
      'new_entity_ids', COALESCE(p_entity_ids, '{}')
    )
  );
END;
$$;

ALTER FUNCTION public.set_member_entity_access(UUID, UUID[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.set_member_entity_access(UUID, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_member_entity_access(UUID, UUID[]) TO authenticated;
