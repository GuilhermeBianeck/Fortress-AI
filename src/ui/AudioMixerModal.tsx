import React, { useState, useSyncExternalStore } from 'react';
import { Check, Play, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { getAudioEngine, type AudioBusName, type AudioMixerSettings } from '@audio/index';
import type { StorySoundId } from '@shared/types';
import { STORY_SOUND_LIST, getStoryStore } from '../story';

export interface AudioMixerModalProps {
  open: boolean;
  onClose: () => void;
}

const BUS_LABELS: Array<{ key: AudioBusName; label: string }> = [
  { key: 'master', label: 'Master Volume' },
  { key: 'sfx', label: 'Cannon & Combat SFX' },
  { key: 'music', label: 'Orchestral Soundtrack' },
  { key: 'ambience', label: 'Wind & Courtyard Ambience' },
  { key: 'ui', label: 'Royal Fanfares & UI' },
];

export const AudioMixerModal: React.FC<AudioMixerModalProps> = ({ open, onClose }) => {
  const audio = getAudioEngine();
  const storyStore = getStoryStore();
  const storySnap = useSyncExternalStore(storyStore.subscribe, storyStore.getSnapshot);
  const [settings, setSettings] = useState<AudioMixerSettings>(() => audio.getSettings());

  if (!open) return null;

  const setVolume = (bus: AudioBusName, value: number) => {
    audio.setVolume(bus, value);
    setSettings(audio.getSettings());
  };

  const toggleBusMute = (bus: AudioBusName) => {
    if (bus === 'master') {
      audio.setMuted(!settings.muted);
    } else {
      audio.setBusMuted(bus, !settings.busMuted[bus]);
    }
    setSettings(audio.getSettings());
  };

  const handleEquipStorySound = (soundId: StorySoundId | null) => {
    void audio.unlock();
    if (storyStore.equipSound(soundId)) {
      audio.setActiveStorySoundPack(soundId);
      if (soundId) audio.playStorySound(soundId);
    }
  };

  const unlockedPacks = STORY_SOUND_LIST.filter((s) => storySnap.unlockedSounds.includes(s.id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091b30]/75 p-4 backdrop-blur-sm"
      data-testid="audio-mixer-modal"
    >
      <div className="royal-plaque-shell max-w-md">
        <span className="royal-plaque-corner is-tl" aria-hidden="true" />
        <span className="royal-plaque-corner is-tr" aria-hidden="true" />
        <span className="royal-plaque-corner is-bl" aria-hidden="true" />
        <span className="royal-plaque-corner is-br" aria-hidden="true" />
        <div className="royal-plaque-body max-h-[88dvh] w-full overflow-y-auto p-6">
          <div className="mb-4 flex items-center justify-between border-b border-[#e2b55a]/45 pb-3">
            <div className="flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-[#ffe187]" />
              <h2 className="royal-title text-lg">ROYAL AUDIO MIXER</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="royal-btn-brass !min-h-[36px] !w-[36px] !p-0"
              aria-label="Close audio mixer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4">
            {BUS_LABELS.map(({ key, label }) => {
              const isMuted = key === 'master' ? settings.muted : settings.busMuted[key];
              const val = Math.round(settings[key] * 100);
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#fff4d4]">{label}</span>
                    <div className="flex items-center gap-2">
                      <span className="w-10 text-right font-mono text-[#ffe082]">{val}%</span>
                      <button
                        type="button"
                        onClick={() => toggleBusMute(key)}
                        className={`rounded border p-1.5 ${
                          isMuted
                            ? 'border-[#f58a78] bg-[#781f18] text-[#ffd6cf]'
                            : 'border-[#c69a4b] bg-[#143960] text-[#fff2c8] hover:brightness-115'
                        }`}
                        title={isMuted ? 'Unmute' : 'Mute'}
                      >
                        {isMuted ? (
                          <VolumeX className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) => setVolume(key, Number(e.target.value) / 100)}
                    className="h-2.5 w-full cursor-pointer accent-[#ffd064]"
                  />
                </div>
              );
            })}
          </div>

          {/* Unlocked Story Campaign Custom Sound Packs */}
          <div className="mt-5 rounded-xl border border-[#e2b55a]/40 bg-[#08172f]/90 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-royal text-[11px] font-black uppercase text-[#ffe082]">
                <Sparkles className="h-3.5 w-3.5 text-[#ffd24c]" />
                Story Sound Packs ({unlockedPacks.length}/{STORY_SOUND_LIST.length})
              </span>
              {storySnap.equippedSoundId && (
                <button
                  type="button"
                  onClick={() => handleEquipStorySound(null)}
                  className="text-[10px] font-bold text-[#9ec2ea] underline hover:text-white"
                >
                  Reset Default
                </button>
              )}
            </div>
            {unlockedPacks.length === 0 ? (
              <p className="text-[11px] text-[#9eb9dc]">
                Complete Story Campaign quests (starting at Quest 3) to unlock custom war horns,
                thunder volleys, dragon roars &amp; royal victory fanfares!
              </p>
            ) : (
              <div className="space-y-1.5">
                {unlockedPacks.map((pack) => {
                  const equipped = storySnap.equippedSoundId === pack.id;
                  return (
                    <div
                      key={pack.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                        equipped
                          ? 'border-[#fde047] bg-[#1d2248]'
                          : 'border-[#334f7d]/60 bg-[#0b1f3e]'
                      }`}
                    >
                      <span className="truncate font-bold text-[#fff4d4]">{pack.name}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            void audio.unlock();
                            audio.playStorySound(pack.id);
                          }}
                          className="rounded border border-[#c69a4b]/60 bg-[#143960] p-1 text-[#fff2c8] hover:brightness-115"
                          title="Preview sound"
                        >
                          <Play className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={equipped}
                          onClick={() => handleEquipStorySound(pack.id)}
                          className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                            equipped
                              ? 'bg-[#facc15] text-[#261403]'
                              : 'bg-[#178a56] text-white hover:brightness-110'
                          }`}
                        >
                          {equipped ? (
                            <span className="inline-flex items-center gap-0.5">
                              <Check className="h-3 w-3" /> Active
                            </span>
                          ) : (
                            'Equip'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                audio.resetSettings();
                setSettings(audio.getSettings());
              }}
              className="royal-btn-brass text-xs"
            >
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={() => {
                void audio.unlock();
                audio.soundBank.playUiSound('click');
                onClose();
              }}
              className="royal-btn-emerald px-6 text-xs uppercase"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
