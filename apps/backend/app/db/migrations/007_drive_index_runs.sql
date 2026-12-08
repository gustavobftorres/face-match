CREATE TABLE public.drive_index_runs (
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    id uuid NOT NULL,
    folder_id text NOT NULL,
    access_token text,
    state text NOT NULL DEFAULT 'indexing' CHECK (state IN ('indexing', 'ready', 'failed', 'superseded')),
    created_at timestamptz NOT NULL DEFAULT now(),
    dispatched_at timestamptz,
    PRIMARY KEY (tenant_id, event_id, id),
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX drive_index_runs_current ON public.drive_index_runs (tenant_id, event_id)
    WHERE state <> 'superseded';

CREATE TABLE public.drive_index_files (
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    run_id uuid NOT NULL,
    file_id text NOT NULL,
    file_name text NOT NULL,
    download_url text,
    thumbnail_url text,
    state text NOT NULL DEFAULT 'pending'
        CHECK (state IN ('pending', 'queued', 'running', 'with_face', 'no_face', 'failed')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at timestamptz NOT NULL DEFAULT now(),
    lease_token uuid,
    error_code text,
    PRIMARY KEY (tenant_id, event_id, run_id, file_id),
    FOREIGN KEY (tenant_id, event_id, run_id) REFERENCES public.drive_index_runs (tenant_id, event_id, id)
        ON DELETE CASCADE,
    CHECK ((state IN ('queued', 'running')) = (lease_token IS NOT NULL)),
    CHECK ((state = 'failed') = (error_code IS NOT NULL))
);

CREATE INDEX drive_index_files_due ON public.drive_index_files (tenant_id, event_id, run_id, available_at)
    WHERE state IN ('pending', 'queued', 'running');

CREATE TABLE public.drive_index_faces (
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    run_id uuid NOT NULL,
    file_id text NOT NULL,
    id uuid NOT NULL,
    encoding vector(128) NOT NULL,
    PRIMARY KEY (tenant_id, event_id, run_id, file_id, id),
    FOREIGN KEY (tenant_id, event_id, run_id, file_id)
        REFERENCES public.drive_index_files (tenant_id, event_id, run_id, file_id) ON DELETE CASCADE
);

ALTER TABLE public.drive_index_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_index_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.drive_index_runs
    USING (tenant_id = public.current_tenant_id()) WITH CHECK (tenant_id = public.current_tenant_id());

ALTER TABLE public.drive_index_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_index_files FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.drive_index_files
    USING (tenant_id = public.current_tenant_id()) WITH CHECK (tenant_id = public.current_tenant_id());

ALTER TABLE public.drive_index_faces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_index_faces FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.drive_index_faces
    USING (tenant_id = public.current_tenant_id()) WITH CHECK (tenant_id = public.current_tenant_id());

CREATE FUNCTION public.list_drive_index_work()
RETURNS TABLE (tenant_id uuid, event_id uuid, run_id uuid, superseded boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
    (
        SELECT r.tenant_id, r.event_id, r.id, false
        FROM public.drive_index_runs r
        WHERE r.state = 'indexing'
          AND EXISTS (
              SELECT 1 FROM public.drive_index_files f
              WHERE (f.tenant_id, f.event_id, f.run_id) = (r.tenant_id, r.event_id, r.id)
                AND f.state IN ('pending', 'queued', 'running') AND f.available_at <= now()
          )
          AND (
              SELECT count(*) FROM public.drive_index_files f
              WHERE (f.tenant_id, f.event_id, f.run_id) = (r.tenant_id, r.event_id, r.id)
                AND f.state IN ('queued', 'running') AND f.available_at > now()
          ) < 8
        ORDER BY coalesce(r.dispatched_at, r.created_at), r.id
        LIMIT 25
    )
    UNION ALL
    (
        SELECT r.tenant_id, r.event_id, r.id, true
        FROM public.drive_index_runs r
        WHERE r.state = 'superseded'
        ORDER BY r.created_at, r.id
        LIMIT 10
    )
$$;

DO $$
DECLARE grantee_name name;
BEGIN
    FOR grantee_name IN
        SELECT r.rolname FROM pg_catalog.pg_proc p
        CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) acl
        JOIN pg_catalog.pg_roles r ON r.oid = acl.grantee
        WHERE p.oid = 'public.list_drive_index_work()'::regprocedure AND acl.grantee <> p.proowner
    LOOP
        EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION public.list_drive_index_work() FROM %I', grantee_name);
    END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.list_drive_index_work() FROM PUBLIC;
