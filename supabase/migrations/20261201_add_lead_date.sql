-- ==============================================================================
-- ROBUSTY CRM — DATA RETROATIVA DE ENTRADA DO LEAD (lead_date)
-- Permite registrar a data real em que o cliente entrou em contato (inclusive
-- datas passadas para carga de base historica), mantendo created_at intacto
-- para auditoria tecnica.
-- ==============================================================================

BEGIN;

-- 1. Adicionar coluna lead_date (aditiva, sem impactar registros existentes)
ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS lead_date DATE NULL;

-- 2. Preencher os registros de producao ja existentes com a data real de criacao (fuso BRT)
UPDATE public.opportunities
SET lead_date = (created_at AT TIME ZONE 'America/Sao_Paulo')::date
WHERE lead_date IS NULL;

-- 3. Definir default CURRENT_DATE para novos registros futuros
ALTER TABLE public.opportunities
  ALTER COLUMN lead_date SET DEFAULT CURRENT_DATE;

CREATE INDEX IF NOT EXISTS idx_opportunities_lead_date
  ON public.opportunities (lead_date DESC);

COMMIT;
