import React, { useState } from 'react';
import type { ArenaId } from '../engine/storage';
import {
  CoproTriggerActiveIcon,
  GearIcon,
  MinimizeDashIcon,
  PPrimeElectricIcon,
} from './BrandIcons';

export interface AgentSamAssistantProps {
  screen: 'home' | 'game' | 'draughts' | 'reversi';
  activeArenaId: ArenaId;
  statusLine: string;
  canUndo?: boolean;
  is2DView?: boolean;
  onOpenSettings: () => void;
  onSwitchArena?: () => void;
  onOpenArchive?: () => void;
  onResetCamera?: () => void;
  onToggle2DView?: () => void;
  onUndo?: () => void;
  onSubmitCommand?: (raw: string) => { ok: boolean; reply: string };
}

export function AgentSamAssistant({
  screen,
  activeArenaId,
  statusLine,
  canUndo = false,
  is2DView = false,
  onOpenSettings,
  onSwitchArena,
  onOpenArchive,
  onResetCamera,
  onToggle2DView,
  onUndo,
  onSubmitCommand,
}: AgentSamAssistantProps) {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [commandInput, setCommandInput] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleRunCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed) return;

    const lower = trimmed.toLowerCase();
    if (lower === 'settings' || lower === 'gear' || lower === 'prefs') {
      onOpenSettings();
      setCommandInput('');
      setFeedback('Opened settings.');
      return;
    }
    if (lower === 'stats' || lower === 'archive' || lower === 'history') {
      onOpenArchive?.();
      setCommandInput('');
      setFeedback('Opened archive & career stats.');
      return;
    }
    if ((lower === 'robo' || lower === 'robo world' || lower === 'robotics') && activeArenaId !== 'robotics') {
      onSwitchArena?.();
      setCommandInput('');
      setFeedback('Switched to Robo World.');
      return;
    }
    if ((lower === 'cathedral' || lower === 'sanctum') && activeArenaId !== 'cathedral') {
      onSwitchArena?.();
      setCommandInput('');
      setFeedback('Switched to Gothic Cathedral.');
      return;
    }
    if (lower === 'camera' || lower === 'reset camera' || lower === 'cam') {
      onResetCamera?.();
      setCommandInput('');
      setFeedback('Camera reset.');
      return;
    }
    if (lower === 'undo' && canUndo) {
      onUndo?.();
      setCommandInput('');
      setFeedback('Reverted last move.');
      return;
    }

    if (onSubmitCommand) {
      const res = onSubmitCommand(trimmed);
      setFeedback(res.reply);
      if (res.ok) setCommandInput('');
      return;
    }

    setFeedback(`Try "settings", "robo world", "stats", or a move like "e4".`);
  };

  if (collapsed) {
    return (
      <div className="agentsam-collapsed-dock" id="agentsam-assistant-collapsed">
        <button
          type="button"
          id="btn-agentsam-open"
          className="agentsam-trigger-pill"
          onClick={() => setCollapsed(false)}
          aria-expanded="false"
          title="Open AgentSam Assistant"
        >
          <CoproTriggerActiveIcon size={20} />
          <span>AgentSam Assistant</span>
        </button>
        <button
          type="button"
          id="btn-agentsam-settings"
          className="agentsam-icon-btn standalone"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          title="Settings"
        >
          <GearIcon size={15} />
        </button>
      </div>
    );
  }

  const isChess = screen === 'home' || screen === 'game';

  return (
    <aside
      id="agentsam-assistant"
      className="agentsam-dock"
      aria-label="AgentSam Assistant"
    >
      <div className="agentsam-header">
        <div className="agentsam-brand">
          <CoproTriggerActiveIcon size={20} />
          <span className="agentsam-title">AgentSam Assistant</span>
        </div>

        <div className="agentsam-header-actions">
          <button
            type="button"
            id="btn-agentsam-settings"
            className="agentsam-icon-btn"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings"
          >
            <GearIcon size={15} />
          </button>
          <button
            type="button"
            id="btn-agentsam-minimize"
            className="agentsam-icon-btn"
            onClick={() => setCollapsed(true)}
            aria-label="Minimize AgentSam Assistant"
            aria-expanded="true"
            title="Minimize Assistant"
          >
            <MinimizeDashIcon size={15} />
          </button>
        </div>
      </div>

      <div className="agentsam-body">
        <div className="agentsam-context-row">
          {isChess && activeArenaId === 'robotics' && <PPrimeElectricIcon size={16} />}
          <span className="agentsam-context-text">{feedback || statusLine}</span>
        </div>

        {isChess && (
          <>
            <div className="agentsam-actions-row">
              {onSwitchArena && (
                <button
                  type="button"
                  id="btn-agentsam-arena"
                  className="agentsam-chip-btn"
                  onClick={() => {
                    onSwitchArena();
                    setFeedback(
                      activeArenaId === 'robotics'
                        ? 'Switched to Gothic Cathedral.'
                        : 'Switched to Robo World.'
                    );
                  }}
                >
                  {activeArenaId === 'robotics' ? (
                    <span>Cathedral</span>
                  ) : (
                    <>
                      <PPrimeElectricIcon size={13} />
                      <span>Robo World</span>
                    </>
                  )}
                </button>
              )}

              {onOpenArchive && (
                <button
                  type="button"
                  id="btn-agentsam-stats"
                  className="agentsam-chip-btn"
                  onClick={onOpenArchive}
                >
                  Stats &amp; Log
                </button>
              )}

              {onResetCamera && !is2DView && (
                <button
                  type="button"
                  id="btn-agentsam-cam"
                  className="agentsam-chip-btn"
                  onClick={() => {
                    onResetCamera();
                    setFeedback('Camera view reset.');
                  }}
                >
                  Reset Cam
                </button>
              )}

              {onToggle2DView && (
                <button
                  type="button"
                  id="btn-agentsam-view"
                  className="agentsam-chip-btn"
                  onClick={onToggle2DView}
                >
                  {is2DView ? '3D View' : '2D View'}
                </button>
              )}
            </div>

            {screen === 'game' && onSubmitCommand && (
              <form className="agentsam-input-row" onSubmit={handleRunCommand}>
                <input
                  id="input-move-notation"
                  type="text"
                  className="agentsam-input"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="Move (e4, Nf3) or command..."
                  aria-label="Enter move notation or AgentSam command"
                />
                <button type="submit" id="btn-submit-notation" className="agentsam-send-btn">
                  Go
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
