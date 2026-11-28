import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  Circle,
  Compass,
  Layers,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AssistantTask,
  AssistantTaskCategory,
  PreviewSubMode,
  UserProfile,
  WorkspaceTabMode,
} from '../types/hologram';

interface MiniRobotAssistantProps {
  profile: UserProfile | null;
  tasks: AssistantTask[];
  isThinking: boolean;
  onCreateTask: (input: {
    title: string;
    category: AssistantTaskCategory;
    targetTab: string;
    details?: string;
  }) => Promise<void>;
  onUpdateTask: (task: AssistantTask) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onRedirect: (tab: WorkspaceTabMode, previewSub?: PreviewSubMode) => void;
  onAskJhon: (prompt: string) => void;
}

const QUICK_ROUTES: Array<{
  label: string;
  category: AssistantTaskCategory;
  tab: WorkspaceTabMode;
  previewSub?: PreviewSubMode;
  icon: typeof Compass;
}> = [
  {
    label: 'Site & Links',
    category: 'site',
    tab: 'preview',
    previewSub: 'site',
    icon: Sparkles,
  },
  {
    label: 'GPS Ao Vivo',
    category: 'gps',
    tab: 'preview',
    previewSub: 'gps',
    icon: MapPin,
  },
  {
    label: 'Fotos Cidades',
    category: 'fotos',
    tab: 'preview',
    previewSub: 'photos',
    icon: Camera,
  },
  {
    label: '10 mil+ Gestão',
    category: 'gerenciamento',
    tab: 'templates',
    icon: Layers,
  },
  {
    label: 'Foto & Vídeo',
    category: 'midia',
    tab: 'studio',
    icon: Compass,
  },
  {
    label: 'Pesquisa Google',
    category: 'pesquisa',
    tab: 'links',
    icon: Search,
  },
];

function MiniHologramAvatar({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;

    const draw = () => {
      t += active ? 0.09 : 0.04;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Cosmic orbital ring
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 10, t * 0.4, 0, Math.PI * 2);
      ctx.stroke();

      // Head silhouette
      const grad = ctx.createRadialGradient(0, -4, 2, 0, 0, 18);
      grad.addColorStop(0, 'rgba(125, 211, 252, 0.95)');
      grad.addColorStop(0.6, 'rgba(14, 165, 233, 0.35)');
      grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 16 + Math.sin(t) * 0.8, 0, Math.PI * 2);
      ctx.fill();

      // Hologram eyes
      ctx.fillStyle = '#e0f2fe';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(-5, -2, 2.2, 0, Math.PI * 2);
      ctx.arc(5, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Speaking/pulse mouth bar
      const mouthW = active ? 8 + Math.sin(t * 3) * 3 : 7;
      ctx.fillRect(-mouthW / 2, 5, mouthW, 1.8);
      ctx.restore();

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      width={56}
      height={56}
      aria-hidden="true"
      className="w-12 h-12 rounded-xl bg-[#040814] border border-sky-400/35 shrink-0"
    />
  );
}

export function MiniRobotAssistant({
  profile,
  tasks,
  isThinking,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onRedirect,
  onAskJhon,
}: MiniRobotAssistantProps) {
  const [expanded, setExpanded] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] =
    useState<AssistantTaskCategory>('gerenciamento');
  const [creating, setCreating] = useState(false);

  const pendingCount = tasks.filter((t) => t.status !== 'concluida').length;

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    const clean = taskTitle.trim();
    if (!clean || creating) return;
    setCreating(true);
    try {
      const targetTab =
        taskCategory === 'gps' || taskCategory === 'fotos' || taskCategory === 'site'
          ? 'preview'
          : taskCategory === 'gerenciamento'
            ? 'templates'
            : taskCategory === 'midia'
              ? 'studio'
              : taskCategory === 'pesquisa'
                ? 'links'
                : 'memory';

      await onCreateTask({
        title: clean,
        category: taskCategory,
        targetTab,
      });
      setTaskTitle('');
    } finally {
      setCreating(false);
    }
  };

  const handleRedirectForCategory = (cat: AssistantTaskCategory) => {
    if (cat === 'gps') onRedirect('preview', 'gps');
    else if (cat === 'fotos') onRedirect('preview', 'photos');
    else if (cat === 'site') onRedirect('preview', 'site');
    else if (cat === 'gerenciamento') onRedirect('templates');
    else if (cat === 'midia') onRedirect('studio');
    else if (cat === 'pesquisa') onRedirect('links');
    else onRedirect('memory');
  };

  return (
    <section
      aria-label="Jhon Auxiliar — Cópia Assistente de Tarefas"
      className="border-t border-sky-400/20 bg-[#070c19] px-4 py-2.5"
    >
      {/* Compact Dock Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <MiniHologramAvatar active={isThinking} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs font-semibold text-sky-100 truncate">
                Jhon Auxiliar {profile?.displayName ? `• Olá, ${profile.displayName}` : ''}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {pendingCount > 0
                ? `${pendingCount} tarefa(s) pendente(s) · Clique para redirecionar ou concluir`
                : 'Cópia do Jhon pronta para auxiliar, redirecionar e concluir tarefas'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {QUICK_ROUTES.slice(0, 3).map((r) => {
            const Icon = r.icon;
            return (
              <button
                key={r.label}
                type="button"
                onClick={() => onRedirect(r.tab, r.previewSub)}
                className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/6 hover:bg-sky-500/20 border border-white/10 text-[11px] text-slate-200 transition-colors"
              >
                <Icon className="w-3 h-3 text-sky-400" />
                <span>{r.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs font-medium text-sky-100 transition-colors"
          >
            <span>{expanded ? 'Ocultar Tarefas' : `Tarefas (${tasks.length})`}</span>
          </button>
        </div>
      </div>

      {/* Expanded Auxiliary Robot Task Hub */}
      {expanded && (
        <div className="mt-3 pt-3 border-t border-white/10 space-y-3">
          {/* Quick Redirect Buttons */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_ROUTES.map((r) => {
              const Icon = r.icon;
              return (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => onRedirect(r.tab, r.previewSub)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-sky-500/25 border border-white/10 text-xs text-slate-200 transition-colors"
                >
                  <Icon className="w-3.5 h-3.5 text-sky-300" />
                  <span>{r.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() =>
                onAskJhon(
                  `Olá Jhon Auxiliar, me ajude a organizar minha próxima tarefa em ${
                    profile?.goal || 'gerenciamento e sites'
                  }.`,
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-xs text-emerald-100"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Pedir Ajuda ao Jhon</span>
            </button>
          </div>

          {/* Add Task Form */}
          <form onSubmit={handleAddTask} className="flex flex-wrap gap-2">
            <select
              value={taskCategory}
              onChange={(e) =>
                setTaskCategory(e.target.value as AssistantTaskCategory)
              }
              className="h-9 px-2.5 rounded-lg bg-[#040814] border border-white/12 text-xs text-slate-200"
            >
              <option value="gerenciamento">Gerenciamento / PDV</option>
              <option value="site">Criação de Site</option>
              <option value="cadastro">Cadastro</option>
              <option value="gps">GPS / Mapa</option>
              <option value="fotos">Fotos de Cidade</option>
              <option value="midia">Foto & Vídeo</option>
              <option value="pesquisa">Pesquisa Google</option>
            </select>
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Nova tarefa para cliente/amigo ou equipe..."
              className="flex-1 min-w-[180px] h-9 px-3 rounded-lg bg-[#040814] border border-white/12 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={creating || !taskTitle.trim()}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-45 border border-sky-400/45 text-xs font-medium text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Criar Tarefa</span>
            </button>
          </form>

          {/* Task Queue */}
          <div className="max-h-[180px] overflow-y-auto space-y-1.5 pr-1">
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Nenhuma tarefa cadastrada ainda. Crie uma acima para o Jhon Auxiliar acompanhar.
              </p>
            ) : (
              tasks.map((task) => {
                const done = task.status === 'concluida';
                return (
                  <div
                    key={task.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                      done
                        ? 'bg-emerald-500/8 border-emerald-400/25 text-slate-400'
                        : 'bg-[#0b1120] border-white/10 text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={done}
                        onClick={() =>
                          onUpdateTask({ ...task, status: 'concluida' })
                        }
                        title={done ? 'Tarefa concluída' : 'Marcar como concluída'}
                        className="text-sky-300 hover:text-emerald-300 disabled:text-emerald-400 shrink-0"
                      >
                        {done ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>
                      <span className={`truncate ${done ? 'line-through' : ''}`}>
                        {task.title}
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/6 text-slate-400 shrink-0">
                        {task.category}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRedirectForCategory(task.category)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/14 text-[11px] text-sky-200"
                      >
                        <span>Abrir Aba</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      {!done && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateTask({ ...task, status: 'em_andamento' });
                            onAskJhon(
                              `Execute e auxilie na tarefa (${task.category}): ${task.title}`,
                            );
                          }}
                          className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-[11px] text-sky-100"
                        >
                          Executar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label={`Remover tarefa ${task.title}`}
                        className="p-1 text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}
