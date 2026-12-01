import React, { useMemo, useState } from 'react'
import {
  Factory,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Search,
  Truck,
  Wrench,
  Calendar,
  Palette,
  ArrowRight,
  ExternalLink,
  User,
  Package,
  X,
} from 'lucide-react'
import type { Order, OrderStatus, Opportunity } from '../types'
import { formatOrderCode, getCleanVehicleModel } from '../utils/formatters'
import {
  getActiveProductionItems,
  getLocalTodayStr,
  formatIsoDateBR,
  PRODUCTION_ALERT_WINDOW_DAYS,
  type ProductionQueueItem,
  type ProductionUrgency,
} from '../utils/productionQueue'
import { CustomAlertModal } from './CustomAlertModal'

interface ProductionViewProps {
  orders: Order[]
  opportunities: Opportunity[]
  onSelectOpportunity: (opp: Opportunity) => void
  onUpdateOrderStatus: (orderId: string, nextStatus: OrderStatus) => Promise<void> | void
}

const ORDER_STATUS_META: Record<
  string,
  { label: string; bg: string; text: string; border: string; next?: OrderStatus; nextLabel?: string }
> = {
  pedido_gerado: {
    label: 'Pedido Gerado',
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    next: 'em_preparacao',
    nextLabel: 'Iniciar Preparação',
  },
  em_preparacao: {
    label: 'Em preparação',
    bg: 'bg-purple-50',
    text: 'text-purple-700',
    border: 'border-purple-200',
    next: 'aguardando_coleta_instalacao',
    nextLabel: 'Pronto p/ Coleta/Inst.',
  },
  aguardando_coleta_instalacao: {
    label: 'Aguardando Coleta/Instalação',
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
    next: 'em_entrega_instalacao',
    nextLabel: 'Enviar p/ Entrega/Inst.',
  },
  em_entrega_instalacao: {
    label: 'Em entrega/Instalação',
    bg: 'bg-cyan-50',
    text: 'text-cyan-700',
    border: 'border-cyan-200',
  },
}

export const ProductionView: React.FC<ProductionViewProps> = ({
  orders,
  opportunities,
  onSelectOpportunity,
  onUpdateOrderStatus,
}) => {
  const [todayStr] = useState(() => getLocalTodayStr())
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | ProductionUrgency>('all')
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'all' | 'transportadora_envio' | 'instalacao_loja'>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [pendingAdvance, setPendingAdvance] = useState<{
    item: ProductionQueueItem
    nextStatus: OrderStatus
    nextLabel: string
  } | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const allItems = useMemo(
    () => getActiveProductionItems(orders, opportunities, todayStr),
    [orders, opportunities, todayStr]
  )

  const counts = useMemo(() => {
    let overdue = 0
    let alert = 0
    let onTrack = 0
    for (const item of allItems) {
      if (item.urgency === 'overdue') overdue++
      else if (item.urgency === 'alert') alert++
      else onTrack++
    }
    return { total: allItems.length, overdue, alert, onTrack }
  }, [allItems])

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return allItems.filter((item) => {
      if (urgencyFilter !== 'all' && item.urgency !== urgencyFilter) return false
      if (fulfillmentFilter !== 'all' && item.fulfillmentType !== fulfillmentFilter) return false
      if (statusFilter !== 'all' && item.normalizedStatus !== statusFilter) return false

      if (q) {
        const code = formatOrderCode(item.order.order_number).toLowerCase()
        const productsText = item.itemsList.map((i) => i.name).join(' ').toLowerCase()
        const match =
          code.includes(q) ||
          item.customerName.toLowerCase().includes(q) ||
          item.vehicleModel.toLowerCase().includes(q) ||
          productsText.includes(q) ||
          (item.productColor || '').toLowerCase().includes(q) ||
          (item.assignedTo || '').toLowerCase().includes(q)
        if (!match) return false
      }
      return true
    })
  }, [allItems, urgencyFilter, fulfillmentFilter, statusFilter, searchTerm])

  const handleOpenItem = (item: ProductionQueueItem) => {
    if (item.linkedOpportunity) {
      onSelectOpportunity(item.linkedOpportunity)
      return
    }
    // Fallback synthetic opportunity if linked opportunity is missing
    onSelectOpportunity({
      id: item.order.opportunity_id || `opp-${item.order.id}`,
      order_number: item.order.order_number,
      assigned_to: item.order.assigned_to || 'Igor',
      contact_id: item.order.contact_id,
      contact: item.order.contact,
      vehicle_model_year: item.vehicleModel,
      stage: 'venda_ganha',
      fulfillment_type: item.fulfillmentType,
      subtotal_products: 0,
      freight_value: 0,
      installation_value: 0,
      discount_value: 0,
      discount_percent: 0,
      final_total: 0,
      payment_method: 'pix',
      production_lead_time: item.productionDate,
      delivery_lead_time: item.deliveryDate,
      product_color: item.productColor,
      pickup_date: item.order.pickup_date,
      pickup_time: item.order.pickup_time,
      installation_date: item.order.installation_date,
      installation_time: item.order.installation_time,
      created_at: item.order.created_at,
      updated_at: item.order.created_at,
    })
  }

  const handleConfirmAdvance = async () => {
    if (!pendingAdvance) return
    const { item, nextStatus } = pendingAdvance
    setUpdatingId(item.order.id)
    setPendingAdvance(null)
    try {
      await onUpdateOrderStatus(item.order.id, nextStatus)
    } finally {
      setUpdatingId(null)
    }
  }

  const hasActiveFilters =
    urgencyFilter !== 'all' ||
    fulfillmentFilter !== 'all' ||
    statusFilter !== 'all' ||
    searchTerm.trim() !== ''

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* KPI Summary Cards (clickable filters) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setUrgencyFilter('all')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer shadow-nexo ${
            urgencyFilter === 'all'
              ? 'bg-slate-900 border-slate-900 text-white'
              : 'bg-white border-slate-100 hover:border-slate-300 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                urgencyFilter === 'all' ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              Fila de Produção
            </span>
            <Factory
              className={`w-4 h-4 ${
                urgencyFilter === 'all' ? 'text-[#EA580C]' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="text-2xl font-extrabold font-mono">{counts.total}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              urgencyFilter === 'all' ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            Pedidos com data de produção
          </div>
        </button>

        <button
          type="button"
          onClick={() => setUrgencyFilter(urgencyFilter === 'overdue' ? 'all' : 'overdue')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer shadow-nexo ${
            urgencyFilter === 'overdue'
              ? 'bg-rose-600 border-rose-600 text-white'
              : counts.overdue > 0
              ? 'bg-rose-50/70 border-rose-200 hover:border-rose-300 text-rose-950'
              : 'bg-white border-slate-100 hover:border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                urgencyFilter === 'overdue'
                  ? 'text-rose-100'
                  : counts.overdue > 0
                  ? 'text-rose-700'
                  : 'text-slate-400'
              }`}
            >
              Atrasados
            </span>
            <AlertTriangle
              className={`w-4 h-4 ${
                urgencyFilter === 'overdue'
                  ? 'text-white'
                  : counts.overdue > 0
                  ? 'text-rose-600'
                  : 'text-slate-300'
              }`}
            />
          </div>
          <div className="text-2xl font-extrabold font-mono">{counts.overdue}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              urgencyFilter === 'overdue' ? 'text-rose-100' : 'text-rose-700/80'
            }`}
          >
            Prazo de produção vencido
          </div>
        </button>

        <button
          type="button"
          onClick={() => setUrgencyFilter(urgencyFilter === 'alert' ? 'all' : 'alert')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer shadow-nexo ${
            urgencyFilter === 'alert'
              ? 'bg-[#EA580C] border-[#EA580C] text-white'
              : counts.alert > 0
              ? 'bg-amber-50/80 border-amber-200 hover:border-amber-300 text-amber-950'
              : 'bg-white border-slate-100 hover:border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                urgencyFilter === 'alert'
                  ? 'text-orange-100'
                  : counts.alert > 0
                  ? 'text-amber-800'
                  : 'text-slate-400'
              }`}
            >
              Alerta ≤ {PRODUCTION_ALERT_WINDOW_DAYS} dias
            </span>
            <Clock
              className={`w-4 h-4 ${
                urgencyFilter === 'alert'
                  ? 'text-white'
                  : counts.alert > 0
                  ? 'text-[#EA580C]'
                  : 'text-slate-300'
              }`}
            />
          </div>
          <div className="text-2xl font-extrabold font-mono">{counts.alert}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              urgencyFilter === 'alert' ? 'text-orange-100' : 'text-amber-800/80'
            }`}
          >
            Próximos de ficar prontos
          </div>
        </button>

        <button
          type="button"
          onClick={() => setUrgencyFilter(urgencyFilter === 'on_track' ? 'all' : 'on_track')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer shadow-nexo ${
            urgencyFilter === 'on_track'
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white border-slate-100 hover:border-emerald-200 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                urgencyFilter === 'on_track' ? 'text-emerald-100' : 'text-slate-400'
              }`}
            >
              No Prazo
            </span>
            <CheckCircle2
              className={`w-4 h-4 ${
                urgencyFilter === 'on_track' ? 'text-white' : 'text-emerald-500'
              }`}
            />
          </div>
          <div className="text-2xl font-extrabold font-mono">{counts.onTrack}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              urgencyFilter === 'on_track' ? 'text-emerald-100' : 'text-slate-500'
            }`}
          >
            Mais de {PRODUCTION_ALERT_WINDOW_DAYS} dias restantes
          </div>
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-100 shadow-nexo flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por pedido, cliente, veículo, produto ou cor..."
            className="w-full pl-10 pr-9 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#EA580C] font-medium"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Fulfillment Filter */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/80">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'transportadora_envio', label: 'Transportadora' },
              { id: 'instalacao_loja', label: 'Instalação Loja' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFulfillmentFilter(opt.id as typeof fulfillmentFilter)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  fulfillmentFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Stage Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
            aria-label="Filtrar por etapa do pedido"
            className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#EA580C] cursor-pointer"
          >
            <option value="all">Todas as Etapas</option>
            <option value="pedido_gerado">Pedido Gerado</option>
            <option value="em_preparacao">Em preparação</option>
            <option value="aguardando_coleta_instalacao">Aguardando Coleta/Instalação</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setUrgencyFilter('all')
                setFulfillmentFilter('all')
                setStatusFilter('all')
                setSearchTerm('')
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Production List */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-nexo p-10 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-center mx-auto text-slate-400">
            <Factory className="w-7 h-7" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-bold text-slate-900">
              {allItems.length === 0
                ? 'Nenhum pedido na fila de produção no momento'
                : 'Nenhum pedido encontrado com esses filtros'}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              {allItems.length === 0
                ? 'Os pedidos aparecem aqui automaticamente assim que são gerados em Pedidos & Coleta e possuem um Prazo de Produção definido — ordenados por urgência com alerta automático nos últimos 5 dias.'
                : 'Tente limpar os filtros ou buscar por outro termo.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const statusMeta =
              ORDER_STATUS_META[item.normalizedStatus] || ORDER_STATUS_META.pedido_gerado

            const accentBar =
              item.urgency === 'overdue'
                ? 'bg-rose-500'
                : item.urgency === 'alert'
                ? 'bg-[#EA580C]'
                : 'bg-emerald-500'

            const countdownStyle =
              item.urgency === 'overdue'
                ? 'bg-rose-100 text-rose-800 border-rose-200'
                : item.urgency === 'alert'
                ? 'bg-orange-100 text-[#C2410C] border-orange-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'

            const isUpdating = updatingId === item.order.id

            return (
              <div
                key={item.order.id}
                onClick={() => handleOpenItem(item)}
                className="bg-white rounded-2xl border border-slate-200/80 hover:border-[#FED7AA] hover:shadow-nexo-hover transition-all shadow-nexo overflow-hidden cursor-pointer group flex"
              >
                {/* Left Urgency Indicator Bar */}
                <div className={`w-1.5 shrink-0 ${accentBar}`} />

                <div className="flex-1 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Order & Production Deadline Info */}
                  <div className="space-y-2.5 flex-1 min-w-0">
                    {/* Top badges row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-xs px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                        {formatOrderCode(item.order.order_number)}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${countdownStyle}`}
                      >
                        {item.urgency === 'overdue' ? (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        ) : item.urgency === 'alert' ? (
                          <Clock className="w-3 h-3 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        )}
                        <span>{item.countdownLabel}</span>
                      </span>

                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}
                      >
                        {statusMeta.label}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                          item.fulfillmentType === 'instalacao_loja'
                            ? 'bg-orange-50 text-[#EA580C] border-orange-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {item.fulfillmentType === 'instalacao_loja' ? (
                          <Wrench className="w-3 h-3" />
                        ) : (
                          <Truck className="w-3 h-3" />
                        )}
                        <span>
                          {item.fulfillmentType === 'instalacao_loja'
                            ? 'Instalação na Loja'
                            : 'Envio Transportadora'}
                        </span>
                      </span>
                    </div>

                    {/* Client & Vehicle */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#EA580C] transition-colors truncate">
                        {item.customerName}
                      </h3>
                      <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-lg">
                        {getCleanVehicleModel(item.vehicleModel)}
                      </span>
                      {item.productColor && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-amber-50 border border-amber-200/70 px-2.5 py-0.5 rounded-lg">
                          <Palette className="w-3 h-3 text-[#EA580C]" />
                          <span>Cor: {item.productColor}</span>
                        </span>
                      )}
                      {item.assignedTo && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500 font-medium">
                          <User className="w-3 h-3 text-slate-400" />
                          <span>{item.assignedTo}</span>
                        </span>
                      )}
                    </div>

                    {/* Products to Produce */}
                    {item.itemsList.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {item.itemsList.map((prod, idx) => (
                          <span
                            key={`${item.order.id}-prod-${idx}`}
                            className="text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200/80 px-2 py-0.5 rounded-lg"
                          >
                            {prod.quantity}x {prod.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right: Dates & Quick Actions */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5 min-w-[210px]">
                    <div className="space-y-1 text-left lg:text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Prazo de Produção
                      </div>
                      <div className="flex items-center lg:justify-end gap-1.5 text-sm font-extrabold font-mono text-slate-900">
                        <Calendar className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>{formatIsoDateBR(item.productionDate)}</span>
                      </div>
                      {item.scheduledDate && (
                        <div className="text-[11px] text-slate-500 font-medium">
                          {item.fulfillmentType === 'instalacao_loja' ? 'Instalação: ' : 'Coleta: '}
                          <span className="font-mono font-bold text-slate-700">
                            {formatIsoDateBR(item.scheduledDate)}
                            {item.scheduledTime ? ` às ${item.scheduledTime}` : ''}
                          </span>
                        </div>
                      )}
                      {!item.scheduledDate && item.deliveryDate && (
                        <div className="text-[11px] text-slate-500 font-medium">
                          Entrega prev.:{' '}
                          <span className="font-mono font-bold text-slate-700">
                            {formatIsoDateBR(item.deliveryDate)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {statusMeta.next && statusMeta.nextLabel && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() =>
                            setPendingAdvance({
                              item,
                              nextStatus: statusMeta.next!,
                              nextLabel: statusMeta.nextLabel!,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[#FFF3EA] hover:bg-[#EA580C] text-[#EA580C] hover:text-white border border-orange-200 hover:border-[#EA580C] transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <span>{isUpdating ? 'Atualizando...' : statusMeta.nextLabel}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        title="Abrir detalhes do pedido"
                        className="p-1.5 rounded-xl text-slate-400 hover:text-[#EA580C] hover:bg-orange-50 border border-slate-200/80 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Confirmation Modal for Advancing Production Stage */}
      <CustomAlertModal
        isOpen={Boolean(pendingAdvance)}
        onClose={() => setPendingAdvance(null)}
        type="warning"
        title="Atualizar Etapa do Pedido"
        message={
          pendingAdvance ? (
            <div className="space-y-2.5 text-sm text-slate-600">
              <p>
                Confirma mover o pedido{' '}
                <strong className="text-slate-900">
                  {formatOrderCode(pendingAdvance.item.order.order_number)} —{' '}
                  {pendingAdvance.item.customerName}
                </strong>{' '}
                para a etapa{' '}
                <strong className="text-[#EA580C]">
                  {ORDER_STATUS_META[pendingAdvance.nextStatus]?.label ||
                    pendingAdvance.nextStatus}
                </strong>
                ?
              </p>
              {pendingAdvance.nextStatus === 'em_entrega_instalacao' && (
                <p className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  Ao avançar para <strong>Em entrega/Instalação</strong>, este pedido sairá automaticamente da Lista de Produção ativa.
                </p>
              )}
            </div>
          ) : (
            ''
          )
        }
        primaryButtonText="Confirmar Atualização"
        onPrimaryAction={() => void handleConfirmAdvance()}
        secondaryButtonText="Cancelar"
        onSecondaryAction={() => setPendingAdvance(null)}
      />
    </div>
  )
}
