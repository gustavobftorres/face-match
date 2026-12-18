ALTER TABLE public.tenant_branding
    ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'comunidades'
        CHECK (category IN ('esportes', 'festas', 'comunidades', 'corporativo')),
    ADD COLUMN IF NOT EXISTS listed_on_hub boolean NOT NULL DEFAULT true;

UPDATE public.tenant_branding b
SET category = CASE t.slug
    WHEN 'siqui' THEN 'festas'
    WHEN 'anyclub' THEN 'esportes'
    WHEN 'apogee' THEN 'comunidades'
    ELSE b.category
END
FROM public.tenants t
WHERE t.id = b.tenant_id AND t.slug IN ('siqui', 'anyclub', 'apogee');

ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS delivery_mode text NOT NULL DEFAULT 'free'
        CHECK (delivery_mode IN ('free', 'paid')),
    ADD COLUMN IF NOT EXISTS watermark_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS price_per_photo_cents integer NOT NULL DEFAULT 0
        CHECK (price_per_photo_cents >= 0),
    ADD COLUMN IF NOT EXISTS bundle_pricing jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS retention_days integer NOT NULL DEFAULT 90
        CHECK (retention_days BETWEEN 1 AND 3650),
    ADD COLUMN IF NOT EXISTS expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS search_count integer NOT NULL DEFAULT 0
        CHECK (search_count >= 0),
    ADD COLUMN IF NOT EXISTS zero_result_count integer NOT NULL DEFAULT 0
        CHECK (zero_result_count >= 0),
    ADD COLUMN IF NOT EXISTS download_count integer NOT NULL DEFAULT 0
        CHECK (download_count >= 0);

CREATE TABLE IF NOT EXISTS public.event_photos (
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    file_id text NOT NULL,
    source_type text NOT NULL DEFAULT 'upload' CHECK (source_type IN ('drive', 'upload')),
    file_name text NOT NULL,
    storage_key_original text,
    storage_key_thumb text,
    storage_key_preview text,
    storage_key_watermarked_thumb text,
    storage_key_watermarked_preview text,
    price_override_cents integer CHECK (price_override_cents IS NULL OR price_override_cents >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, event_id, file_id),
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_photos_tenant_event
    ON public.event_photos (tenant_id, event_id, created_at DESC);

ALTER TABLE public.event_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.event_photos;
CREATE POLICY tenant_isolation ON public.event_photos
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

CREATE TABLE IF NOT EXISTS public.photo_removal_requests (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    file_id text NOT NULL,
    requester_contact text NOT NULL CHECK (length(requester_contact) BETWEEN 3 AND 254),
    reason text CHECK (reason IS NULL OR length(reason) <= 500),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_photo_removal_requests_event
    ON public.photo_removal_requests (tenant_id, event_id, status, created_at DESC);

ALTER TABLE public.photo_removal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photo_removal_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.photo_removal_requests;
CREATE POLICY tenant_isolation ON public.photo_removal_requests
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

CREATE TABLE IF NOT EXISTS public.orders (
    tenant_id uuid NOT NULL,
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    buyer_email text NOT NULL CHECK (length(buyer_email) BETWEEN 3 AND 254),
    buyer_name text CHECK (buyer_name IS NULL OR length(buyer_name) <= 120),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled', 'expired')),
    subtotal_cents integer NOT NULL CHECK (subtotal_cents >= 0),
    platform_fee_cents integer NOT NULL DEFAULT 0 CHECK (platform_fee_cents >= 0),
    total_cents integer NOT NULL CHECK (total_cents >= 0),
    fee_passed_to_buyer boolean NOT NULL DEFAULT true,
    gateway_name text NOT NULL DEFAULT 'mock',
    gateway_reference text,
    pix_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_event
    ON public.orders (tenant_id, event_id, created_at DESC);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.orders;
CREATE POLICY tenant_isolation ON public.orders
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

CREATE TABLE IF NOT EXISTS public.order_items (
    tenant_id uuid NOT NULL,
    order_id uuid NOT NULL,
    event_id uuid NOT NULL,
    file_id text NOT NULL,
    file_name text NOT NULL,
    unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
    PRIMARY KEY (tenant_id, order_id, file_id),
    FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.order_items;
CREATE POLICY tenant_isolation ON public.order_items
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

CREATE TABLE IF NOT EXISTS public.download_grants (
    token_hash bytea PRIMARY KEY,
    tenant_id uuid NOT NULL,
    order_id uuid NOT NULL,
    event_id uuid NOT NULL,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_download_grants_order
    ON public.download_grants (tenant_id, order_id);

ALTER TABLE public.download_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_grants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.download_grants;
CREATE POLICY tenant_isolation ON public.download_grants
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

DROP FUNCTION IF EXISTS public.list_public_hub_clients();

CREATE FUNCTION public.list_public_hub_clients()
RETURNS TABLE (
    tenant_id uuid,
    name text,
    slug text,
    primary_hostname text,
    theme_key text,
    tagline text,
    instagram_url text,
    palette text,
    colors jsonb,
    theme_version integer,
    has_logo boolean,
    published_event_count bigint,
    recent_events jsonb,
    category text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
    SELECT
        t.id AS tenant_id,
        t.name,
        t.slug,
        (
            SELECT d.hostname
            FROM public.tenant_domains d
            WHERE d.tenant_id = t.id
            ORDER BY CASE WHEN d.hostname LIKE '%.localhost' THEN 1 ELSE 0 END, d.hostname
            LIMIT 1
        ) AS primary_hostname,
        COALESCE(b.theme_key, 'custom') AS theme_key,
        b.tagline,
        b.instagram_url,
        b.palette,
        COALESCE(b.colors, '{}'::jsonb) AS colors,
        COALESCE(b.theme_version, 1) AS theme_version,
        (b.logo_png IS NOT NULL) AS has_logo,
        (
            SELECT count(*)
            FROM public.events e
            WHERE e.tenant_id = t.id AND e.status = 'published'
        ) AS published_event_count,
        COALESCE(
            (
                SELECT jsonb_agg(ev ORDER BY ev->>'indexed_at' DESC NULLS LAST, ev->>'created_at' DESC)
                FROM (
                    SELECT jsonb_build_object(
                        'id', e.id::text,
                        'name', e.name,
                        'slug', e.slug,
                        'description', e.description,
                        'photo_count', e.photo_count,
                        'faces_count', e.faces_count,
                        'index_status', e.index_status,
                        'indexed_at', e.indexed_at,
                        'created_at', e.created_at,
                        'delivery_mode', e.delivery_mode
                    ) AS ev
                    FROM public.events e
                    WHERE e.tenant_id = t.id AND e.status = 'published'
                    ORDER BY e.indexed_at DESC NULLS LAST, e.created_at DESC
                    LIMIT 6
                ) sub
            ),
            '[]'::jsonb
        ) AS recent_events,
        COALESCE(b.category, 'comunidades') AS category
    FROM public.tenants t
    LEFT JOIN public.tenant_branding b ON b.tenant_id = t.id
    WHERE t.status = 'active' AND COALESCE(b.listed_on_hub, true) = true
    ORDER BY
        CASE t.slug WHEN 'siqui' THEN 0 WHEN 'anyclub' THEN 1 WHEN 'apogee' THEN 2 ELSE 10 END,
        t.created_at ASC
$$;

REVOKE ALL ON FUNCTION public.list_public_hub_clients() FROM PUBLIC;

DROP FUNCTION IF EXISTS public.register_self_service_tenant(text, text, text, text, text, text, boolean);

CREATE FUNCTION public.register_self_service_tenant(
    p_name text,
    p_slug text,
    p_hostname text,
    p_owner_email text,
    p_password_hash text,
    p_category text,
    p_listed_on_hub boolean
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
DECLARE
    v_tenant_id uuid := pg_catalog.gen_random_uuid();
    v_user_id uuid;
    v_email text := lower(trim(p_owner_email));
BEGIN
    PERFORM pg_catalog.pg_advisory_xact_lock(759346184);

    IF EXISTS (SELECT 1 FROM public.tenants WHERE slug = p_slug) THEN
        RAISE EXCEPTION 'slug already in use' USING ERRCODE = '23505';
    END IF;
    IF EXISTS (SELECT 1 FROM public.tenant_domains WHERE hostname = p_hostname) THEN
        RAISE EXCEPTION 'hostname already in use' USING ERRCODE = '23505';
    END IF;
    IF EXISTS (SELECT 1 FROM public.users WHERE lower(email) = v_email) THEN
        RAISE EXCEPTION 'email already registered' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.tenants (id, name, slug, status)
    VALUES (v_tenant_id, p_name, p_slug, 'active');

    INSERT INTO public.tenant_domains (id, tenant_id, hostname)
    VALUES (pg_catalog.gen_random_uuid(), v_tenant_id, p_hostname);

    INSERT INTO public.tenant_branding (tenant_id, palette, colors, theme_key, category, listed_on_hub)
    VALUES (
        v_tenant_id,
        'violet',
        '{"primary":"#6D238E","secondary":"#82C5B6","accent":"#E6511A","background":"#FCF9F2","surface":"#FFFFFF","text":"#211E1D"}'::jsonb,
        'custom',
        p_category,
        p_listed_on_hub
    );

    v_user_id := pg_catalog.gen_random_uuid();
    INSERT INTO public.users (id, email, display_name, password_hash)
    VALUES (v_user_id, v_email, p_name, p_password_hash);

    INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
    VALUES (v_tenant_id, v_user_id, 'owner');

    RETURN v_tenant_id;
END $$;

REVOKE ALL ON FUNCTION public.register_self_service_tenant(text, text, text, text, text, text, boolean) FROM PUBLIC;

DROP FUNCTION IF EXISTS public.list_expired_events();

CREATE FUNCTION public.list_expired_events()
RETURNS TABLE (tenant_id uuid, event_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
    SELECT e.tenant_id, e.id
    FROM public.events e
    WHERE e.expires_at IS NOT NULL
      AND e.expires_at <= now()
      AND (e.faces_count > 0 OR e.status <> 'closed')
    ORDER BY e.expires_at ASC, e.id
    LIMIT 50
$$;

REVOKE ALL ON FUNCTION public.list_expired_events() FROM PUBLIC;
