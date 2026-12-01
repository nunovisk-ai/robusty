-- ==============================================================================
-- ROBUSTY CRM — SEPARACAO DE VEICULOS: JUMPY, EXPERT E SCUDO (LINHA K0)
-- Permite metricas e relatorios individuais por modelo sem duplicar produtos
-- no catalogo e preservando integralmente todos os dados de producao.
-- ==============================================================================

BEGIN;

-- 1. Adicionar suporte a multiplos veiculos compativeis por produto (aditivo)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS compatible_vehicle_ids UUID[] NULL;

CREATE INDEX IF NOT EXISTS idx_products_compatible_vehicle_ids
  ON public.products USING GIN (compatible_vehicle_ids);

-- 2. Criar os 3 veiculos individuais (Jumpy, Expert e Scudo)
INSERT INTO public.vehicles (id, slug, make, model, year_range, standard_installation_cost, notes, is_active)
VALUES
  (
    '66666666-6666-6666-6666-666666666661',
    'jumpy',
    'Citroën',
    'Jumpy',
    '2017-2026',
    0.00,
    'Linha K0 — compartilha bagageiros MX 120, Aba Dupla, Extreme (3,30m), deck e escada com Expert e Scudo.',
    true
  ),
  (
    '66666666-6666-6666-6666-666666666662',
    'expert',
    'Peugeot',
    'Expert',
    '2017-2026',
    0.00,
    'Linha K0 — compartilha bagageiros MX 120, Aba Dupla, Extreme (3,30m), deck e escada com Jumpy e Scudo.',
    true
  ),
  (
    '66666666-6666-6666-6666-666666666663',
    'scudo',
    'Fiat',
    'Scudo',
    '2022-2026',
    0.00,
    'Linha K0 — compartilha bagageiros MX 120, Aba Dupla, Extreme (3,30m), deck e escada com Jumpy e Expert.',
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  make = EXCLUDED.make,
  model = EXCLUDED.model,
  year_range = EXCLUDED.year_range,
  standard_installation_cost = EXCLUDED.standard_installation_cost,
  notes = EXCLUDED.notes,
  is_active = true;

-- 3. Vincular os produtos da linha K0 aos 3 veiculos separados (sem duplicar produtos/SKUs)
UPDATE public.products
SET compatible_vehicle_ids = ARRAY[
  '66666666-6666-6666-6666-666666666661'::uuid,
  '66666666-6666-6666-6666-666666666662'::uuid,
  '66666666-6666-6666-6666-666666666663'::uuid
]
WHERE compatible_vehicle_id = '66666666-6666-6666-6666-666666666666';

-- 4. Popular compatible_vehicle_ids para todos os demais produtos especificos
UPDATE public.products
SET compatible_vehicle_ids = ARRAY[compatible_vehicle_id]
WHERE compatible_vehicle_id IS NOT NULL
  AND compatible_vehicle_id <> '66666666-6666-6666-6666-666666666666'
  AND compatible_vehicle_ids IS NULL;

-- 5. Desativar o registro legado agrupado (preservando FK caso exista historico)
UPDATE public.vehicles
SET is_active = false
WHERE id = '66666666-6666-6666-6666-666666666666';

-- 6. Deixar o campo de veiculo em branco nas oportunidades que estavam no grupo antigo
--    para classificacao manual exata (Jumpy, Expert ou Scudo) pela equipe
UPDATE public.opportunities
SET
  vehicle_id = NULL,
  vehicle_model_year = NULL
WHERE vehicle_id = '66666666-6666-6666-6666-666666666666';

-- 7. View de relatorio de vendas e conversao por veiculo (pronta para dashboards)
CREATE OR REPLACE VIEW public.vw_sales_metrics_by_vehicle AS
SELECT
  v.id AS vehicle_id,
  v.slug,
  v.make,
  v.model,
  COUNT(o.id) AS total_leads,
  COUNT(o.id) FILTER (WHERE o.stage NOT IN ('venda_ganha', 'venda_perdida')) AS active_leads,
  COUNT(o.id) FILTER (WHERE o.stage = 'venda_ganha') AS won_deals,
  COUNT(o.id) FILTER (WHERE o.stage = 'venda_perdida') AS lost_deals,
  COALESCE(SUM(o.final_total) FILTER (WHERE o.stage = 'venda_ganha'), 0)::NUMERIC(12, 2) AS won_revenue,
  COALESCE(SUM(o.final_total) FILTER (WHERE o.stage NOT IN ('venda_ganha', 'venda_perdida')), 0)::NUMERIC(12, 2) AS pipeline_revenue
FROM public.vehicles v
LEFT JOIN public.opportunities o ON o.vehicle_id = v.id
WHERE v.is_active = true
GROUP BY v.id, v.slug, v.make, v.model
ORDER BY won_deals DESC, total_leads DESC, v.model ASC;

COMMIT;
