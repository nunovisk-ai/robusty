import React, { useState, useRef, useEffect, useMemo } from 'react'
import { Menu, Plus, Bell, Check, ExternalLink, X, Factory, AlertTriangle, Clock } from 'lucide-react'
import { FaStore, FaUser } from 'react-icons/fa6'
import type { ActiveTab } from './Sidebar'
import type { CurrentUser } from './LoginView'
import type { Opportunity, OpportunityTask, Order } from '../types'
import { formatOrderCode, getCleanVehicleModel } from '../utils/formatters'
import {
  getActiveProductionItems,
  getLocalTodayStr,
  formatIsoDateBR,
  PRODUCTION_ALERT_WINDOW_DAYS,
} from '../utils/productionQueue'

interface TopBarProps {
  activeTab: ActiveTab
  onToggleMobile: () => void
  onNewLeadClick: () => void
  currentUser?: CurrentUser | null
  onLogout?: () => void
  opportunities?: Opportunity[]
  orders?: Order[]
  onSelectOpportunity?: (opp: Opportunity) => void
  onOpenProduction?: () => void
  onToggleTask?: (oppId: string, taskId: string) => void
}

export const TopBar: React.FC<TopBarProps> = ({ 
  activeTab, 
  onToggleMobile, 
  onNewLeadClick,
  currentUser: _currentUser,
  onLogout: _onLogout,
  opportunities = [],
  orders = [],
  onSelectOpportunity,
  onOpenProduction,
  onToggleTask
}) => {
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false)
  const notificationRef = useRef<HTMLDivElement>(null)

  const getTabTitle = (tab: ActiveTab) => {
    switch (tab) {
      case 'kanban': return 'Funil de Vendas'
      case 'budget': return 'Gerador de Orçamento'
      case 'catalog': return 'Catálogo Oficial Fev/2026'
      case 'orders': return 'Pedidos & Coleta'
      case 'production': return 'Lista de Produção'
      case 'lost_opportunities': return 'Oportunidades Perdidas'
      case 'calendar': return 'Agenda'
      case 'settings': return 'Configurações & Parâmetros'
    }
  }

  const title = getTabTitle(activeTab)

  const [todayStr] = useState(() => getLocalTodayStr())

  // Extrair todas as tarefas pendentes de todas as oportunidades
  const allPendingTasks = useMemo(() => {
    const list: Array<{ task: OpportunityTask; opportunity: Opportunity }> = []

    opportunities.forEach((opp) => {
      if (opp.tasks && opp.tasks.length > 0) {
        opp.tasks.forEach((t) => {
          if (!t.completed) {
            list.push({ task: t, opportunity: opp })
          }
        })
      }
    })

    // Ordenar: primeiro tarefas atrasadas, depois hoje, depois futuras, por fim sem prazo
    return list.sort((a, b) => {
      const dateA = (a.task.due_date || '9999-12-31') + 'T' + (a.task.due_time || '00:00')
      const dateB = (b.task.due_date || '9999-12-31') + 'T' + (b.task.due_time || '00:00')
      return dateA.localeCompare(dateB)
    })
  }, [opportunities])

  // Alertas automáticos de produção (pedidos atrasados ou faltando <= 5 dias para a data de produção)
  const productionAlerts = useMemo(() => {
    return getActiveProductionItems(orders, opportunities, todayStr).filter((item) => item.isAlert)
  }, [orders, opportunities, todayStr])

  // Total de alertas urgentes (tarefas atrasadas/hoje + pedidos em alerta de produção <= 5 dias)
  const urgentTaskCount = useMemo(() => {
    return allPendingTasks.filter((item) => Boolean(item.task.due_date && item.task.due_date <= todayStr)).length
  }, [allPendingTasks, todayStr])

  const urgentCount = urgentTaskCount + productionAlerts.length
  const totalNotificationsCount = allPendingTasks.length + productionAlerts.length

  // Fechar dropdown ao clicar fora
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false)
      }
    }
    if (isNotificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isNotificationsOpen])

  return (
    <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-slate-100 px-6 sm:px-8 flex items-center justify-between">
      {/* Left: Mobile trigger & Page Title */}
      <div className="flex items-center gap-4">
        <button
          onClick={onToggleMobile}
          className="md:hidden p-2.5 rounded-2xl text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer outline-none focus:outline-none"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#121212] tracking-tight leading-tight">
            {title}
          </h1>
        </div>
      </div>

      {/* Right: Notification Bell & Quick Actions */}
      <div className="flex items-center gap-3">
        {/* Central de Lembretes / Alertas de Produção */}
        <div className="relative" ref={notificationRef}>
          <button
            type="button"
            onClick={() => setIsNotificationsOpen((prev) => !prev)}
            title="Alertas de Produção & Lembretes do CRM"
            className={`relative p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-center ${
              isNotificationsOpen
                ? 'bg-orange-50 border-[#EA580C] text-[#EA580C]'
                : urgentCount > 0
                ? 'bg-white border-amber-300 text-amber-600 hover:bg-amber-50/50'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Bell className="w-4 h-4" />
            {urgentCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-[18px] h-[18px] bg-[#EA580C] text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white animate-pulse">
                {urgentCount}
              </span>
            )}
          </button>

          {/* Dropdown Modal de Notificações */}
          {isNotificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200/90 shadow-xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="p-3.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#EA580C]" />
                  <span className="text-xs font-bold text-slate-800">Alertas & Lembretes</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-[#EA580C]">
                    {totalNotificationsCount} ativo(s)
                  </span>
                  <button
                    onClick={() => setIsNotificationsOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
                {/* Seção 1: Alertas de Produção (<= 5 dias ou atrasados) */}
                {productionAlerts.length > 0 && (
                  <div className="bg-orange-50/30">
                    <div className="px-3.5 py-2 bg-orange-50/80 border-b border-orange-100 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#C2410C]">
                        <Factory className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>Alertas de Produção (≤ {PRODUCTION_ALERT_WINDOW_DAYS} dias)</span>
                      </div>
                      {onOpenProduction && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsNotificationsOpen(false)
                            onOpenProduction()
                          }}
                          className="text-[10px] font-bold text-[#EA580C] hover:underline cursor-pointer"
                        >
                          Ver fila completa
                        </button>
                      )}
                    </div>

                    <div className="divide-y divide-orange-100/70">
                      {productionAlerts.map((item) => {
                        const isOverdue = item.urgency === 'overdue'
                        return (
                          <div
                            key={`prod-alert-${item.order.id}`}
                            className={`p-3 transition-colors hover:bg-orange-50/60 flex items-start gap-2.5 ${
                              isOverdue ? 'bg-rose-50/40' : ''
                            }`}
                          >
                            <div
                              className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                isOverdue
                                  ? 'bg-rose-100 text-rose-600'
                                  : 'bg-orange-100 text-[#EA580C]'
                              }`}
                            >
                              {isOverdue ? (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {formatOrderCode(item.order.order_number)} • {item.customerName}
                                </span>
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 border ${
                                    isOverdue
                                      ? 'bg-rose-100 text-rose-700 border-rose-200'
                                      : 'bg-amber-100 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {item.countdownLabel}
                                </span>
                              </div>

                              <div className="text-[11px] text-slate-600 truncate">
                                {getCleanVehicleModel(item.vehicleModel)}
                                {item.productColor ? ` • ${item.productColor}` : ''} • Prazo:{' '}
                                <strong className="font-mono text-slate-800">
                                  {formatIsoDateBR(item.productionDate)}
                                </strong>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <span className="text-[10px] text-slate-500 font-medium">
                                  {item.fulfillmentType === 'instalacao_loja'
                                    ? 'Instalação na Loja'
                                    : 'Envio Transportadora'}
                                </span>

                                {onSelectOpportunity && item.linkedOpportunity && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsNotificationsOpen(false)
                                      onSelectOpportunity(item.linkedOpportunity!)
                                    }}
                                    className="text-[10px] font-bold text-[#EA580C] hover:text-[#c2410c] flex items-center gap-1 cursor-pointer"
                                  >
                                    <span>Abrir Pedido</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Seção 2: Tarefas / Lembretes */}
                {allPendingTasks.length === 0 && productionAlerts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 space-y-1">
                    <p className="font-semibold text-slate-600">Nenhum alerta ou lembrete pendente!</p>
                    <p className="text-[11px]">Você está em dia com a produção e todas as tarefas.</p>
                  </div>
                ) : allPendingTasks.length > 0 ? (
                  <div>
                    {productionAlerts.length > 0 && (
                      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-600">
                        Lembretes & Tarefas ({allPendingTasks.length})
                      </div>
                    )}
                    <div className="divide-y divide-slate-100">
                      {allPendingTasks.map(({ task, opportunity }) => {
                        const isOverdue = Boolean(task.due_date && task.due_date < todayStr)
                        const isToday = Boolean(task.due_date && task.due_date === todayStr)

                        return (
                          <div
                            key={task.id}
                            className={`p-3 transition-colors hover:bg-slate-50 flex items-start gap-2.5 ${
                              isOverdue ? 'bg-rose-50/20' : isToday ? 'bg-amber-50/20' : ''
                            }`}
                          >
                            {/* 1-Click Complete Checkbox */}
                            <button
                              type="button"
                              onClick={() => onToggleTask?.(opportunity.id, task.id)}
                              title="Marcar como concluída"
                              className="mt-0.5 w-4 h-4 rounded border border-slate-300 hover:border-[#EA580C] bg-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                            >
                              {task.completed && <Check className="w-3 h-3 text-emerald-600" />}
                            </button>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {task.title}
                                </span>
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full shrink-0 ${
                                    isOverdue
                                      ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                      : isToday
                                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {!task.due_date ? 'Sem prazo' : isOverdue ? '⚠️ Atrasada' : isToday ? '⏰ Hoje' : `📅 ${task.due_date}`}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                                <span className="truncate">
                                  {opportunity.contact?.full_name || 'Cliente'} •{' '}
                                  <strong className="text-slate-700">{formatOrderCode(opportunity.order_number || task.order_number)}</strong>
                                </span>
                                {task.due_time && (
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {task.due_time}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[10px] text-slate-500 flex items-center gap-1">
                                  {task.assigned_to === 'Loja' ? (
                                    <FaStore className="w-2.5 h-2.5 text-amber-600" />
                                  ) : (
                                    <FaUser className="w-2.5 h-2.5 text-slate-400" />
                                  )}
                                  <span>{task.assigned_to || 'Sem responsável'}</span>
                                </span>

                                {onSelectOpportunity && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsNotificationsOpen(false)
                                      onSelectOpportunity(opportunity)
                                    }}
                                    className="text-[10px] font-bold text-[#EA580C] hover:text-[#c2410c] flex items-center gap-1 cursor-pointer"
                                  >
                                    <span>Ver Orçamento</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Botão Nova Oportunidade (Exibido nas outras abas) */}
        {activeTab !== 'kanban' && activeTab !== 'orders' && activeTab !== 'production' && activeTab !== 'lost_opportunities' && activeTab !== 'calendar' && activeTab !== 'budget' && activeTab !== 'catalog' && (
          <button
            onClick={onNewLeadClick}
            className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-[#EA580C] hover:bg-[#c2410c] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Nova Oportunidade</span>
            <span className="sm:hidden">Novo</span>
          </button>
        )}
      </div>
    </header>
  )
}
