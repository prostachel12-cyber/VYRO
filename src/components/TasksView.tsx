import { useEffect, useState } from 'react';
import { Check, ExternalLink, RefreshCw } from 'lucide-react';
import type { PlayerProfile, TaskItem } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { openTelegramUrl, triggerHaptic } from '../lib/telegram.ts';

interface TasksViewProps {
  onProfileUpdate: (profile: PlayerProfile) => void;
}

export function TasksView({ onProfileUpdate }: TasksViewProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ taskId: number; message: string; isError: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getTasks()
      .then((res) => {
        if (active) setTasks(res.tasks);
      })
      .catch((err) => {
        if (active) {
          setFeedback({
            taskId: -1,
            message: err instanceof ApiError ? err.message : 'Unable to load tasks.',
            isError: true,
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCheck(task: TaskItem) {
    setFeedback(null);
    setCheckingId(task.id);
    try {
      const res = await api.verifyTask(task.id);
      setTasks(res.tasks);
      onProfileUpdate(res.profile);
      triggerHaptic('success');
      setFeedback({
        taskId: task.id,
        message: `Verified. +${res.reward.toLocaleString()} VYRO credited.`,
        isError: false,
      });
    } catch (err) {
      triggerHaptic('error');
      setFeedback({
        taskId: task.id,
        message: err instanceof ApiError ? err.message : 'Membership verification failed.',
        isError: true,
      });
    } finally {
      setCheckingId(null);
    }
  }

  return (
    <section className="w-full flex flex-col gap-5 animate-view-enter">
      <div>
        <h1 className="text-xl font-semibold text-white">Tasks</h1>
        <p className="text-xs text-neutral-400 mt-1">
          Complete verified Telegram channel tasks to earn VYRO once per account.
        </p>
      </div>

      {feedback && feedback.taskId === -1 && (
        <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-3.5 text-xs text-neutral-300">
          {feedback.message}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-xs text-neutral-400">
          Loading tasks...
        </div>
      ) : tasks.length === 0 ? (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-xs text-neutral-400">
          No active tasks right now.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {tasks.map((task) => {
            const taskMsg = feedback && feedback.taskId === task.id ? feedback : null;
            return (
              <div
                key={task.id}
                className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-white">{task.channelName}</h2>
                    <p className="text-xs text-neutral-400 mt-0.5">{task.title}</p>
                    <p className="text-[11px] text-neutral-500 mt-1 truncate">{task.channelUrl}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono tabular-nums text-sm font-semibold text-white">
                      +{task.reward.toLocaleString()}
                    </span>
                    <span className="block text-[11px] text-neutral-500">VYRO</span>
                  </div>
                </div>

                {task.completed ? (
                  <div className="h-11 rounded-xl border border-neutral-800 bg-black px-4 flex items-center justify-center gap-2 text-xs font-medium text-neutral-300">
                    <Check className="w-4 h-4" />
                    Completed
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => openTelegramUrl(task.channelUrl)}
                      className="h-11 rounded-xl border border-neutral-700 bg-black text-white text-xs font-semibold flex items-center justify-center gap-2 hover:border-neutral-500 cursor-pointer"
                    >
                      JOIN
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={checkingId !== null}
                      onClick={() => void handleCheck(task)}
                      className="h-11 rounded-xl bg-white text-black text-xs font-semibold flex items-center justify-center gap-2 hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                    >
                      {checkingId === task.id ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          CHECKING
                        </>
                      ) : (
                        'CHECK'
                      )}
                    </button>
                  </div>
                )}

                {taskMsg && (
                  <p className="text-xs text-neutral-300 border-t border-neutral-900 pt-3">
                    {taskMsg.message}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
