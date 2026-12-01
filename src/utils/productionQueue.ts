import type { Order, OrderStatus, Opportunity, FulfillmentType } from '../types'

export const PRODUCTION_ALERT_WINDOW_DAYS = 5

export const ACTIVE_PRODUCTION_ORDER_STATUSES: OrderStatus[] = [
  'pedido_gerado',
  'em_preparacao',
  'aguardando_coleta_instalacao',
]

export type ProductionUrgency = 'overdue' | 'alert' | 'on_track'

export interface ProductionQueueItem {
  order: Order
  linkedOpportunity?: Opportunity
  normalizedStatus: OrderStatus
  productionDate: string // YYYY-MM-DD
  daysRemaining: number
  urgency: ProductionUrgency
  isAlert: boolean // true when overdue or <= 5 days
  countdownLabel: string
  customerName: string
  vehicleModel: string
  itemsList: Array<{ name: string; quantity: number }>
  productColor?: string
  fulfillmentType: FulfillmentType
  assignedTo?: string
  deliveryDate?: string
  scheduledDate?: string
  scheduledTime?: string
}

export function getLocalTodayStr(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function normalizeOrderStatusForQueue(status?: string): OrderStatus {
  if (status === 'pedido_recebido') return 'pedido_gerado'
  if (status === 'em_preparacao_loja') return 'em_preparacao'
  if (
    status === 'aguardando_coleta_transportadora' ||
    status === 'aguardando_instalacao_agendada'
  ) {
    return 'aguardando_coleta_instalacao'
  }
  if (
    status === 'em_transporte_ou_instalacao' ||
    status === 'aguardando_emissao_nf'
  ) {
    return 'em_entrega_instalacao'
  }
  return (status as OrderStatus) || 'pedido_gerado'
}

export function isIsoDateStr(val?: string | null): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val.trim()))
}

export function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number)
  const [ty, tm, td] = toDateStr.split('-').map(Number)
  const fromUtc = Date.UTC(fy, fm - 1, fd)
  const toUtc = Date.UTC(ty, tm - 1, td)
  return Math.round((toUtc - fromUtc) / 86_400_000)
}

export function formatIsoDateBR(dateStr?: string): string {
  if (!dateStr) return '—'
  const clean = dateStr.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean
  const [y, m, d] = clean.split('-')
  return `${d}/${m}/${y}`
}

export function buildCountdownLabel(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const abs = Math.abs(daysRemaining)
    return abs === 1 ? 'Atrasado há 1 dia' : `Atrasado há ${abs} dias`
  }
  if (daysRemaining === 0) {
    return 'Prazo é hoje!'
  }
  if (daysRemaining === 1) {
    return 'Falta 1 dia'
  }
  return `Faltam ${daysRemaining} dias`
}

export function getActiveProductionItems(
  orders: Order[],
  opportunities: Opportunity[],
  todayStr: string = getLocalTodayStr()
): ProductionQueueItem[] {
  const items: ProductionQueueItem[] = []

  for (const ord of orders) {
    const normalizedStatus = normalizeOrderStatusForQueue(ord.status)

    // Somente pedidos em produção ativa (exclui em entrega/instalação, concluído e cancelado)
    if (!ACTIVE_PRODUCTION_ORDER_STATUSES.includes(normalizedStatus)) {
      continue
    }

    const linkedOpportunity =
      opportunities.find(
        (o) =>
          o.id === ord.opportunity_id ||
          (ord.order_number && o.order_number === ord.order_number)
      ) || ord.opportunity

    // Se a oportunidade vinculada estiver perdida/encerrada, não deve aparecer na produção
    if (linkedOpportunity?.stage === 'venda_perdida') {
      continue
    }

    // Prioriza a data de produção atualizada da oportunidade vinculada ou do pedido
    // Se a oportunidade existe no estado mais recente e limpou o campo, respeita a remoção imediatamente
    const rawProductionDate =
      linkedOpportunity !== undefined
        ? linkedOpportunity.production_lead_time ?? ord.production_lead_time
        : ord.production_lead_time

    // Se a oportunidade vinculada existe no array `opportunities` (estado sincronizado),
    // ela é a fonte mais recente de edição — se o usuário limpou lá, desaparece imediatamente
    const syncedOpp = opportunities.find((o) => o.id === ord.opportunity_id)
    const effectiveProductionDate = syncedOpp
      ? syncedOpp.production_lead_time
      : rawProductionDate

    if (!isIsoDateStr(effectiveProductionDate)) {
      continue
    }

    const productionDate = effectiveProductionDate.trim()
    const daysRemaining = diffCalendarDays(todayStr, productionDate)
    const urgency: ProductionUrgency =
      daysRemaining < 0
        ? 'overdue'
        : daysRemaining <= PRODUCTION_ALERT_WINDOW_DAYS
        ? 'alert'
        : 'on_track'

    const customerName =
      linkedOpportunity?.contact?.full_name ||
      ord.contact?.full_name ||
      'Cliente sem nome'

    const vehicleModel =
      linkedOpportunity?.vehicle?.model ||
      linkedOpportunity?.vehicle_model_year ||
      ord.opportunity?.vehicle?.model ||
      ord.opportunity?.vehicle_model_year ||
      'Utilitário'

    const rawItems = linkedOpportunity?.items || ord.opportunity?.items || []
    const itemsList = rawItems.map((it) => ({
      name: it.product?.name || 'Produto Robusty',
      quantity: it.quantity || 1,
    }))

    const productColor =
      syncedOpp?.product_color ??
      linkedOpportunity?.product_color ??
      ord.product_color

    const fulfillmentType: FulfillmentType =
      syncedOpp?.fulfillment_type ||
      linkedOpportunity?.fulfillment_type ||
      ord.fulfillment_type ||
      'transportadora_envio'

    const deliveryDate =
      syncedOpp?.delivery_lead_time ??
      linkedOpportunity?.delivery_lead_time ??
      ord.delivery_lead_time

    const scheduledDate =
      fulfillmentType === 'instalacao_loja'
        ? syncedOpp?.installation_date ?? ord.installation_date
        : syncedOpp?.pickup_date ?? ord.pickup_date

    const scheduledTime =
      fulfillmentType === 'instalacao_loja'
        ? syncedOpp?.installation_time ?? ord.installation_time
        : syncedOpp?.pickup_time ?? ord.pickup_time

    items.push({
      order: ord,
      linkedOpportunity: syncedOpp || linkedOpportunity,
      normalizedStatus,
      productionDate,
      daysRemaining,
      urgency,
      isAlert: daysRemaining <= PRODUCTION_ALERT_WINDOW_DAYS,
      countdownLabel: buildCountdownLabel(daysRemaining),
      customerName,
      vehicleModel,
      itemsList,
      productColor,
      fulfillmentType,
      assignedTo: syncedOpp?.assigned_to || ord.assigned_to,
      deliveryDate: isIsoDateStr(deliveryDate) ? deliveryDate : undefined,
      scheduledDate: isIsoDateStr(scheduledDate) ? scheduledDate : undefined,
      scheduledTime,
    })
  }

  // Ordenar por urgência: data de produção mais próxima / mais atrasada primeiro
  return items.sort((a, b) => {
    if (a.daysRemaining !== b.daysRemaining) {
      return a.daysRemaining - b.daysRemaining
    }
    return (a.order.order_number || 0) - (b.order.order_number || 0)
  })
}
