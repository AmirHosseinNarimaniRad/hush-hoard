import { sound } from "../audio/sound";
import { useMuted } from "../audio/useSound";

export function SoundToggle() {
  const muted = useMuted();
  return (
    <button
      className="sound-toggle"
      onClick={() => sound.setMuted(!muted)}
      aria-pressed={muted}
      aria-label={muted ? "Unmute sound" : "Mute sound"}
      title={muted ? "Sound off" : "Sound on"}
    >
      {muted ? (
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M4 9h4l5-4v14l-5-4H4z" />
          <path d="M16 9l5 6M21 9l-5 6" className="stroke" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M4 9h4l5-4v14l-5-4H4z" />
          <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" className="stroke" />
        </svg>
      )}
    </button>
  );
}
