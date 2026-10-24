ALTER TABLE public.blocks DROP CONSTRAINT blocks_status_check;
ALTER TABLE public.blocks ADD CONSTRAINT blocks_status_check CHECK (status = ANY (ARRAY['active'::text, 'draft'::text, 'candidate'::text, 'suspended'::text])) NOT VALID;
ALTER TABLE public.blocks VALIDATE CONSTRAINT blocks_status_check;