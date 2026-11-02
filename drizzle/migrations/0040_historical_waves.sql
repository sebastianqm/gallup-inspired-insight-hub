ALTER TABLE public.survey_waves DROP CONSTRAINT IF EXISTS survey_waves_wave_type_check;
ALTER TABLE public.survey_waves ADD CONSTRAINT survey_waves_wave_type_check CHECK (wave_type = ANY (ARRAY['baseline','pulse_1','pulse_2','historical_monthly']));
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS termination_date date;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS exit_reason text;
COMMENT ON COLUMN public.employees.termination_date IS 'Set for former employees who only appear in historical survey waves.';