import React, { useState } from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import { getAudioEngine, type AudioBusName, type AudioMixerSettings } from '@audio/index';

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
        <div className="royal-plaque-body w-full p-6">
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
                      {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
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

        <div className="mt-6 flex items-center justify-between gap-2">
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
