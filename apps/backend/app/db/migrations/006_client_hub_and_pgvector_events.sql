DO $$
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS lakebase_vector CASCADE;
    EXCEPTION WHEN feature_not_supported OR undefined_file THEN
        CREATE EXTENSION IF NOT EXISTS vector;
    END;
END $$;

ALTER TABLE public.users
    ALTER COLUMN google_subject DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS password_hash text;

ALTER TABLE public.users
    DROP CONSTRAINT IF EXISTS users_auth_method_check;
ALTER TABLE public.users
    ADD CONSTRAINT users_auth_method_check
    CHECK (google_subject IS NOT NULL OR (email IS NOT NULL AND password_hash IS NOT NULL));

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
    ON public.users (lower(email))
    WHERE email IS NOT NULL;

ALTER TABLE public.tenant_branding
    ADD COLUMN IF NOT EXISTS theme_key text NOT NULL DEFAULT 'custom'
        CHECK (theme_key IN ('siqui', 'anyclub', 'apogee', 'custom')),
    ADD COLUMN IF NOT EXISTS tagline text CHECK (tagline IS NULL OR length(tagline) <= 240),
    ADD COLUMN IF NOT EXISTS instagram_url text CHECK (instagram_url IS NULL OR length(instagram_url) <= 255);

ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS drive_folder_id text,
    ADD COLUMN IF NOT EXISTS drive_access_token text,
    ADD COLUMN IF NOT EXISTS photo_count integer NOT NULL DEFAULT 0 CHECK (photo_count >= 0),
    ADD COLUMN IF NOT EXISTS faces_count integer NOT NULL DEFAULT 0 CHECK (faces_count >= 0),
    ADD COLUMN IF NOT EXISTS index_status text NOT NULL DEFAULT 'idle'
        CHECK (index_status IN ('idle', 'indexing', 'ready', 'failed')),
    ADD COLUMN IF NOT EXISTS indexed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.event_faces (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    file_id text NOT NULL,
    file_name text NOT NULL,
    download_url text,
    thumbnail_url text,
    encoding vector(128) NOT NULL,
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_faces_tenant_event
    ON public.event_faces (tenant_id, event_id);
CREATE INDEX IF NOT EXISTS idx_event_faces_tenant_event_file
    ON public.event_faces (tenant_id, event_id, file_id);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'lakebase_vector') THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_event_faces_encoding_ann ON public.event_faces USING lakebase_ann (encoding vector_l2_ops)';
    END IF;
END $$;

ALTER TABLE public.event_faces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_faces FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.event_faces;
CREATE POLICY tenant_isolation ON public.event_faces
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

CREATE OR REPLACE FUNCTION public.list_public_hub_clients()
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
    recent_events jsonb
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
                        'created_at', e.created_at
                    ) AS ev
                    FROM public.events e
                    WHERE e.tenant_id = t.id AND e.status = 'published'
                    ORDER BY e.indexed_at DESC NULLS LAST, e.created_at DESC
                    LIMIT 6
                ) sub
            ),
            '[]'::jsonb
        ) AS recent_events
    FROM public.tenants t
    LEFT JOIN public.tenant_branding b ON b.tenant_id = t.id
    WHERE t.status = 'active'
    ORDER BY
        CASE t.slug WHEN 'siqui' THEN 0 WHEN 'anyclub' THEN 1 WHEN 'apogee' THEN 2 ELSE 10 END,
        t.created_at ASC
$$;

REVOKE ALL ON FUNCTION public.list_public_hub_clients() FROM PUBLIC;
