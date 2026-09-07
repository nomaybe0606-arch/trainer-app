import { ArrowLeft, Search, Plus, Trash2, ChevronDown, ChevronUp, BookOpen } from 'lucide-react';
import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Screen } from '../lib/types';
import { supabase, getTrainerId } from '../lib/supabase';
import { templateCatalogQueryKey } from '../lib/hooks';
import { deleteWorkoutTemplate } from '../lib/templateService';
import TemplateHoldPreview from './TemplateHoldPreview';
import { useTemplateHoldPreview } from '../lib/useTemplateHoldPreview';

interface Template {
  id: string;
  name: string;
  description: string;
  category: 'global' | 'trainer' | 'client';
  is_global?: boolean;
  client_id?: string | null;
  client_name?: string;
}

interface Props { returnTo?: Screen; onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function TemplatesScreen({ returnTo, onNavigate }: Props) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'ready' | 'my' | 'clients'>('ready');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set());
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const { preview: templatePreview, bindTemplatePress } = useTemplateHoldPreview();
  const backScreen = returnTo ?? 'workout-builder';

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      let data: any[] = [];

      if (tab === 'ready') {
        const { data: d } = await supabase.from('workout_templates').select('*')
          .or('is_global.eq.true,category.eq.global')
          .order('name');
        data = d ?? [];
      } else if (tab === 'my') {
        const { data: d } = await supabase.from('workout_templates').select('*')
          .eq('trainer_id', getTrainerId()).eq('category', 'trainer').order('name');
        data = d ?? [];
      } else if (tab === 'clients') {
        const { data: d } = await supabase.from('workout_templates').select('*')
          .eq('trainer_id', getTrainerId()).eq('category', 'client').order('name');
        data = d ?? [];

        const clientIds = [...new Set(
          data.map(template => template.client_id).filter((id): id is string => Boolean(id)),
        )];
        if (clientIds.length > 0) {
          const { data: clients, error: clientsError } = await supabase
            .from('clients')
            .select('id, first_name, last_name')
            .eq('trainer_id', getTrainerId())
            .in('id', clientIds);
          if (clientsError) throw clientsError;
          const clientNames = new Map((clients ?? []).map(client => [
            client.id,
            `${client.first_name} ${client.last_name}`,
          ]));
          data = data.map(template => ({
            ...template,
            client_name: template.client_id ? clientNames.get(template.client_id) : undefined,
          }));
        }
      }

      setTemplates(data);
    } catch (err) {
      console.error('Load templates error:', err);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const toggleClient = (clientId: string) => {
    const newExpanded = new Set(expandedClients);
    if (newExpanded.has(clientId)) {
      newExpanded.delete(clientId);
    } else {
      newExpanded.add(clientId);
    }
    setExpandedClients(newExpanded);
  };

  const deleteTemplate = async (id: string) => {
    try {
      await deleteWorkoutTemplate(id);
      setDeleteId(null);
      await queryClient.invalidateQueries({
        queryKey: templateCatalogQueryKey(getTrainerId()),
        exact: true,
      });
      await loadTemplates();
    } catch (error) {
      console.error('Delete template error:', error);
      alert('Не удалось удалить шаблон. Попробуйте ещё раз.');
    }
  };

  const getFilteredTemplates = () => {
    return templates.filter(t =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.description?.toLowerCase().includes(search.toLowerCase())
    );
  };

  const groupClientTemplates = () => {
    const filtered = getFilteredTemplates();
    const grouped: Record<string, Template[]> = {};

    filtered.forEach(t => {
      const key = t.client_id || 'unknown';
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(t);
    });

    return grouped;
  };

  const filtered = getFilteredTemplates();
  const clientGroups = tab === 'clients' ? groupClientTemplates() : {};

  const tabs = [
    { id: 'ready', label: 'Готовые' },
    { id: 'my', label: 'Мои' },
    { id: 'clients', label: 'Клиенты' },
  ];

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={() => onNavigate(backScreen)} className="btn-ghost px-2 py-1.5">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold text-gray-900 flex-1">Шаблоны</h1>
          <button onClick={() => onNavigate('workout-builder', { returnTo: 'templates' })} className="btn-primary gap-1.5 text-sm px-3 py-2">
            <Plus className="w-4 h-4" />
            Новый
          </button>
        </div>

        {/* Search */}
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Поиск..."
              className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
        </div>

        {/* Tabs */}
        <div className="px-4 pb-3 flex gap-1 border-b border-gray-100 overflow-x-auto">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id as 'ready' | 'my' | 'clients'); setSearch(''); }}
              className={`pressable px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors relative ${
                tab === t.id
                  ? 'text-primary-600'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t.label}
              {tab === t.id && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600" />}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="px-4 pt-4">
        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="card p-4 animate-pulse h-12" />
            ))}
          </div>
        ) : tab === 'clients' ? (
          <div className="space-y-3">
            {Object.entries(clientGroups).length === 0 ? (
              <div className="card p-8 text-center">
                <BookOpen className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400">Шаблоны клиентов не найдены</p>
              </div>
            ) : (
              Object.entries(clientGroups).map(([clientId, clientTemplates]) => {
                const isExpanded = expandedClients.has(clientId);
                const firstTemplate = clientTemplates[0];
                const clientName = firstTemplate.client_name || 'Неизвестный клиент';

                return (
                  <div key={clientId} className="card overflow-hidden">
                    <button
                      onClick={() => toggleClient(clientId)}
                      className="w-full p-4 hover:bg-gray-50 transition-colors flex items-center gap-3"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-gray-400 shrink-0" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-gray-400 shrink-0" />
                      )}
                      <div className="flex-1 text-left min-w-0">
                        <p className="font-medium text-gray-900">{clientName}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{clientTemplates.length} {clientTemplates.length === 1 ? 'шаблон' : 'шаблонов'}</p>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-gray-100 divide-y divide-gray-50">
                        {clientTemplates.map(t => (
                          <div
                            key={t.id}
                            className="p-4 flex items-center gap-3 group hover:bg-gray-50 transition-colors"
                          >
                            <div {...bindTemplatePress(t)} className="flex-1 min-w-0 select-none [-webkit-touch-callout:none]">
                              <p className="text-sm font-medium text-gray-900">{t.name}</p>
                              {t.description && <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setDeleteId(t.id)}
                                className="p-1.5 text-gray-300 hover:text-red-500 data-[pressed=true]:text-red-600 transition-colors"
                                aria-label="Удалить шаблон"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.length === 0 ? (
              <div className="card p-8 text-center">
                <BookOpen className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400">Шаблоны не найдены</p>
              </div>
            ) : (
              filtered.map(t => (
                <div
                  key={t.id}
                  className="card p-4 flex items-center gap-3 group hover:bg-gray-50 transition-colors"
                >
                  <div {...bindTemplatePress(t)} className="flex-1 min-w-0 select-none [-webkit-touch-callout:none]">
                    <p className="text-sm font-medium text-gray-900">{t.name}</p>
                    {t.description && <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>}
                  </div>
                  {tab === 'my' && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setDeleteId(t.id)}
                        className="p-1.5 text-gray-300 hover:text-red-500 data-[pressed=true]:text-red-600 transition-colors"
                        aria-label="Удалить шаблон"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <TemplateHoldPreview preview={templatePreview} />

      {/* Delete Confirmation */}
      {deleteId && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-5 max-w-sm w-full">
            <h3 className="text-base font-bold text-gray-900 mb-2">Удалить шаблон?</h3>
            <p className="text-sm text-gray-500 mb-4">Это действие нельзя отменить.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteId(null)} className="btn-secondary flex-1">
                Отмена
              </button>
              <button
                onClick={() => deleteTemplate(deleteId)}
                className="bg-red-500 text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-red-600 flex-1"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
