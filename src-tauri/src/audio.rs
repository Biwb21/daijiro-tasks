use std::f32::consts::PI;
use std::time::Duration as StdDuration;

use rodio::{OutputStream, Sink, Source};

const SAMPLE_RATE: u32 = 44_100;

#[derive(Clone, Copy)]
struct ToneSegment {
    freq_hz: f32,
    duration_ms: u32,
    gap_ms: u32,
    volume: f32,
}

fn preset_notes(kind: &str) -> &'static [ToneSegment] {
    match kind {
        // C5 -> E5 -> G5 (arpejo ascendente suave ao concluir foco)
        "focus_complete" => &[
            ToneSegment { freq_hz: 523.25, duration_ms: 110, gap_ms: 18, volume: 0.21 },
            ToneSegment { freq_hz: 659.25, duration_ms: 110, gap_ms: 18, volume: 0.22 },
            ToneSegment { freq_hz: 783.99, duration_ms: 150, gap_ms: 0, volume: 0.23 },
        ],
        // G5 -> E5 (2 notas calmas ao concluir pausa)
        "break_complete" => &[
            ToneSegment { freq_hz: 783.99, duration_ms: 115, gap_ms: 24, volume: 0.20 },
            ToneSegment { freq_hz: 659.25, duration_ms: 150, gap_ms: 0, volume: 0.19 },
        ],
        // E5 -> A5 (blip curto ao concluir tarefa ou meta de hábito)
        "task_done" => &[
            ToneSegment { freq_hz: 659.25, duration_ms: 68, gap_ms: 14, volume: 0.20 },
            ToneSegment { freq_hz: 880.00, duration_ms: 85, gap_ms: 0, volume: 0.21 },
        ],
        // D5 -> G5 (ronronado/chime discreto ao fazer carinho no Daijiro)
        "pet" => &[
            ToneSegment { freq_hz: 587.33, duration_ms: 65, gap_ms: 14, volume: 0.16 },
            ToneSegment { freq_hz: 783.99, duration_ms: 85, gap_ms: 0, volume: 0.17 },
        ],
        // Toque duplo gentil para lembretes em segundo plano
        "reminder" => &[
            ToneSegment { freq_hz: 659.25, duration_ms: 85, gap_ms: 45, volume: 0.19 },
            ToneSegment { freq_hz: 659.25, duration_ms: 105, gap_ms: 0, volume: 0.20 },
        ],
        _ => &[
            ToneSegment { freq_hz: 659.25, duration_ms: 80, gap_ms: 0, volume: 0.18 },
        ],
    }
}

/// Mistura suave de onda triangular (72%) + senoidal (28%) para soar 8-bit sem aspereza.
fn soft_retro_wave(phase: f32) -> f32 {
    let tri = 4.0 * (phase - (phase + 0.5).floor()).abs() - 1.0;
    let sine = (2.0 * PI * phase).sin();
    tri * 0.72 + sine * 0.28
}

fn generate_pcm_samples(kind: &str) -> Vec<f32> {
    let segments = preset_notes(kind);
    let mut out = Vec::new();
    let attack_samples = ((SAMPLE_RATE as f32) * 0.012) as usize; // 12ms attack
    let release_samples = ((SAMPLE_RATE as f32) * 0.022) as usize; // 22ms decay

    for seg in segments {
        let tone_len = ((SAMPLE_RATE as u64) * (seg.duration_ms as u64) / 1000) as usize;
        let gap_len = ((SAMPLE_RATE as u64) * (seg.gap_ms as u64) / 1000) as usize;

        for i in 0..tone_len {
            let t = i as f32 / SAMPLE_RATE as f32;
            let phase = (t * seg.freq_hz).fract();
            let wave = soft_retro_wave(phase);

            let env_in = if i < attack_samples && attack_samples > 0 {
                i as f32 / attack_samples as f32
            } else {
                1.0
            };
            let rem = tone_len.saturating_sub(1).saturating_sub(i);
            let env_out = if rem < release_samples && release_samples > 0 {
                rem as f32 / release_samples as f32
            } else {
                1.0
            };
            let tail_fade = (1.0 - (i as f32 / tone_len.max(1) as f32) * 0.35).max(0.0);
            let env = env_in.min(env_out) * tail_fade;
            out.push((wave * seg.volume * env).clamp(-0.95, 0.95));
        }

        if gap_len > 0 {
            out.extend(std::iter::repeat_n(0.0, gap_len));
        }
    }

    out
}

struct PcmSamplesSource {
    samples: Vec<f32>,
    idx: usize,
}

impl Iterator for PcmSamplesSource {
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        let val = self.samples.get(self.idx).copied()?;
        self.idx += 1;
        Some(val)
    }
}

impl Source for PcmSamplesSource {
    fn current_frame_len(&self) -> Option<usize> {
        Some(self.samples.len().saturating_sub(self.idx))
    }

    fn channels(&self) -> u16 {
        1
    }

    fn sample_rate(&self) -> u32 {
        SAMPLE_RATE
    }

    fn total_duration(&self) -> Option<StdDuration> {
        Some(StdDuration::from_secs_f64(
            self.samples.len() as f64 / SAMPLE_RATE as f64,
        ))
    }
}

pub fn encode_wav_pcm16(samples: &[f32]) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let riff_len = 36u32.saturating_add(data_len);
    let byte_rate = SAMPLE_RATE * 2;
    let mut wav = Vec::with_capacity(44 + data_len as usize);

    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&riff_len.to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes()); // PCM chunk size
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM linear format
    wav.extend_from_slice(&1u16.to_le_bytes()); // Mono
    wav.extend_from_slice(&SAMPLE_RATE.to_le_bytes());
    wav.extend_from_slice(&byte_rate.to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes()); // Block align
    wav.extend_from_slice(&16u16.to_le_bytes()); // Bits per sample
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());

    for &s in samples {
        let clamped = s.clamp(-1.0, 1.0);
        let pcm = (clamped * i16::MAX as f32) as i16;
        wav.extend_from_slice(&pcm.to_le_bytes());
    }
    wav
}

fn try_play_rodio(samples: Vec<f32>) -> Result<(), String> {
    let (_stream, stream_handle) =
        OutputStream::try_default().map_err(|e| format!("OutputStream::try_default: {e}"))?;
    let sink = Sink::try_new(&stream_handle).map_err(|e| format!("Sink::try_new: {e}"))?;
    sink.append(PcmSamplesSource { samples, idx: 0 });
    sink.sleep_until_end();
    Ok(())
}

#[cfg(target_os = "linux")]
fn try_play_linux_cli(samples: &[f32]) -> Result<(), String> {
    let wav = encode_wav_pcm16(samples);
    let tmp_name = format!(
        "daijiro-sound-{}-{}.wav",
        std::process::id(),
        uuid::Uuid::new_v4()
    );
    let tmp_path = std::env::temp_dir().join(tmp_name);
    std::fs::write(&tmp_path, wav).map_err(|e| format!("Falha ao criar WAV temporário: {e}"))?;

    let mut played = false;
    for player in ["pw-play", "paplay"] {
        match std::process::Command::new(player).arg(&tmp_path).status() {
            Ok(status) if status.success() => {
                played = true;
                break;
            }
            _ => {}
        }
    }

    let _ = std::fs::remove_file(&tmp_path);
    if played {
        Ok(())
    } else {
        Err("Nem rodio nem pw-play/paplay conseguiram reproduzir áudio.".to_string())
    }
}

#[cfg(not(target_os = "linux"))]
fn try_play_linux_cli(_samples: &[f32]) -> Result<(), String> {
    Err("Fallback CLI de áudio disponível apenas no Linux.".to_string())
}

pub fn play(kind: &str) {
    let kind_owned = kind.to_string();
    std::thread::spawn(move || {
        let samples = generate_pcm_samples(&kind_owned);
        if samples.is_empty() {
            return;
        }
        if let Err(rodio_err) = try_play_rodio(samples.clone()) {
            if let Err(cli_err) = try_play_linux_cli(&samples) {
                eprintln!("[audio] Aviso: rodio falhou ({rodio_err}); fallback falhou ({cli_err})");
            }
        }
    });
}

#[tauri::command]
pub fn play_sound(kind: String) {
    play(&kind);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_presets_and_wav_header() {
        for kind in ["focus_complete", "break_complete", "task_done", "pet", "reminder"] {
            let samples = generate_pcm_samples(kind);
            assert!(!samples.is_empty(), "preset {kind} must emit samples");
            assert!(samples.iter().all(|s| s.abs() <= 0.96));

            let wav = encode_wav_pcm16(&samples);
            assert_eq!(&wav[0..4], b"RIFF");
            assert_eq!(&wav[8..12], b"WAVE");
            assert_eq!(&wav[36..40], b"data");
            assert_eq!(wav.len(), 44 + samples.len() * 2);
        }
    }
}
