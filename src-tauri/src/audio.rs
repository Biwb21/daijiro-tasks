use std::f32::consts::PI;
use std::time::{Duration as StdDuration, SystemTime, UNIX_EPOCH};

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
        // C5 (523.25Hz) -> E5 (659.25Hz) -> G5 (783.99Hz), ~120ms cada
        "focus_complete" => &[
            ToneSegment { freq_hz: 523.25, duration_ms: 120, gap_ms: 18, volume: 0.40 },
            ToneSegment { freq_hz: 659.25, duration_ms: 120, gap_ms: 18, volume: 0.42 },
            ToneSegment { freq_hz: 783.99, duration_ms: 150, gap_ms: 0, volume: 0.45 },
        ],
        // G5 -> E5, ~140ms cada
        "break_complete" => &[
            ToneSegment { freq_hz: 783.99, duration_ms: 140, gap_ms: 22, volume: 0.41 },
            ToneSegment { freq_hz: 659.25, duration_ms: 155, gap_ms: 0, volume: 0.39 },
        ],
        // E5 -> A5 (880Hz), ~75ms cada
        "task_done" => &[
            ToneSegment { freq_hz: 659.25, duration_ms: 75, gap_ms: 14, volume: 0.40 },
            ToneSegment { freq_hz: 880.00, duration_ms: 90, gap_ms: 0, volume: 0.42 },
        ],
        // A5 (880Hz) -> C6 (1046.5Hz), ~65ms cada
        "pet" => &[
            ToneSegment { freq_hz: 880.00, duration_ms: 65, gap_ms: 14, volume: 0.38 },
            ToneSegment { freq_hz: 1046.50, duration_ms: 80, gap_ms: 0, volume: 0.40 },
        ],
        // D5 (587.33Hz) -> A5 (880Hz), ~110ms cada
        "reminder" => &[
            ToneSegment { freq_hz: 587.33, duration_ms: 110, gap_ms: 35, volume: 0.40 },
            ToneSegment { freq_hz: 880.00, duration_ms: 125, gap_ms: 0, volume: 0.43 },
        ],
        _ => &[
            ToneSegment { freq_hz: 659.25, duration_ms: 90, gap_ms: 0, volume: 0.40 },
        ],
    }
}

/// Mistura suave de onda triangular (70%) + senoidal (30%) para soar 8-bit agradável sem estalo.
fn soft_retro_wave(phase: f32) -> f32 {
    let tri = 4.0 * (phase - (phase + 0.5).floor()).abs() - 1.0;
    let sine = (2.0 * PI * phase).sin();
    tri * 0.70 + sine * 0.30
}

fn generate_pcm_samples(kind: &str) -> Vec<f32> {
    let segments = preset_notes(kind);
    let mut out = Vec::new();
    let attack_samples = ((SAMPLE_RATE as f32) * 0.008) as usize; // ~8ms attack
    let release_samples = ((SAMPLE_RATE as f32) * 0.020) as usize; // 20ms decay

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
            let tail_fade = (1.0 - (i as f32 / tone_len.max(1) as f32) * 0.25).max(0.0);
            let env = env_in.min(env_out) * tail_fade;
            out.push((wave * seg.volume * env).clamp(-0.98, 0.98));
        }

        if gap_len > 0 {
            out.extend(std::iter::repeat_n(0.0, gap_len));
        }
    }

    out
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
    wav.extend_from_slice(&1u16.to_le_bytes()); // audio_format = 1 (PCM)
    wav.extend_from_slice(&1u16.to_le_bytes()); // num_channels = 1 (Mono)
    wav.extend_from_slice(&SAMPLE_RATE.to_le_bytes());
    wav.extend_from_slice(&byte_rate.to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes()); // block_align = 2
    wav.extend_from_slice(&16u16.to_le_bytes()); // bits_per_sample = 16
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());

    for &s in samples {
        let clamped = s.clamp(-1.0, 1.0);
        let pcm = (clamped * i16::MAX as f32) as i16;
        wav.extend_from_slice(&pcm.to_le_bytes());
    }
    wav
}

pub fn generate_wav_bytes(kind: &str) -> Vec<u8> {
    let samples = generate_pcm_samples(kind);
    encode_wav_pcm16(&samples)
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

fn try_play_rodio(samples: Vec<f32>) -> Result<(), String> {
    let (_stream, stream_handle) =
        OutputStream::try_default().map_err(|e| format!("OutputStream::try_default: {e}"))?;
    let sink = Sink::try_new(&stream_handle).map_err(|e| format!("Sink::try_new: {e}"))?;
    sink.append(PcmSamplesSource { samples, idx: 0 });
    sink.sleep_until_end();
    // Garante dreno final do buffer ALSA/PipeWire antes de dropar _stream
    std::thread::sleep(StdDuration::from_millis(80));
    Ok(())
}

#[cfg(target_os = "linux")]
fn try_play_linux_cli(wav_bytes: &[u8]) -> Result<(), String> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_name = format!("daijiro-sfx-{}-{}.wav", std::process::id(), nanos);
    let tmp_path = std::env::temp_dir().join(tmp_name);
    std::fs::write(&tmp_path, wav_bytes)
        .map_err(|e| format!("Falha ao gravar WAV temporário: {e}"))?;

    let players: &[(&str, &[&str])] = &[
        ("pw-play", &[]),
        ("paplay", &[]),
        ("aplay", &["-q"]),
    ];

    let mut errors: Vec<String> = Vec::new();
    let mut played = false;

    for (bin, extra_args) in players {
        let mut cmd = std::process::Command::new(bin);
        for arg in *extra_args {
            cmd.arg(arg);
        }
        cmd.arg(&tmp_path)
            .env_remove("LD_LIBRARY_PATH")
            .env_remove("LD_PRELOAD")
            .env_remove("QT_PLUGIN_PATH")
            .env_remove("GTK_PATH");

        match cmd.status() {
            Ok(status) if status.success() => {
                played = true;
                break;
            }
            Ok(status) => {
                let msg = format!("{bin} saiu com status {status}");
                eprintln!("[daijiro-audio] {msg}");
                errors.push(msg);
            }
            Err(err) => {
                let msg = format!("{bin} indisponível ({err})");
                eprintln!("[daijiro-audio] {msg}");
                errors.push(msg);
            }
        }
    }

    let _ = std::fs::remove_file(&tmp_path);

    if played {
        Ok(())
    } else {
        Err(errors.join("; "))
    }
}

#[cfg(not(target_os = "linux"))]
fn try_play_linux_cli(_wav_bytes: &[u8]) -> Result<(), String> {
    Err("Players CLI disponíveis apenas no Linux.".to_string())
}

pub fn play_blocking(kind: &str) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        let wav_bytes = generate_wav_bytes(kind);
        if wav_bytes.len() <= 44 {
            return Err("Nenhum sample de áudio gerado.".to_string());
        }
        match try_play_linux_cli(&wav_bytes) {
            Ok(()) => return Ok(()),
            Err(cli_err) => {
                eprintln!("[daijiro-audio] Players Linux falharam ({cli_err}); tentando fallback rodio...");
                let samples = generate_pcm_samples(kind);
                return try_play_rodio(samples).map_err(|rodio_err| {
                    let combined = format!("CLI: {cli_err} | rodio: {rodio_err}");
                    eprintln!("[daijiro-audio] Falha total de áudio: {combined}");
                    combined
                });
            }
        }
    }

    #[cfg(not(target_os = "linux"))]
    {
        let samples = generate_pcm_samples(kind);
        if samples.is_empty() {
            return Err("Nenhum sample de áudio gerado.".to_string());
        }
        try_play_rodio(samples).map_err(|rodio_err| {
            eprintln!("[daijiro-audio] Falha rodio: {rodio_err}");
            rodio_err
        })
    }
}

pub fn play(kind: &str) {
    let kind_owned = kind.to_string();
    std::thread::spawn(move || {
        if let Err(err) = play_blocking(&kind_owned) {
            eprintln!("[daijiro-audio] Erro ao tocar '{kind_owned}': {err}");
        }
    });
}

#[tauri::command]
pub async fn play_sound(kind: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || play_blocking(&kind))
        .await
        .map_err(|e| format!("Falha na thread de áudio: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_wav_bytes_and_nonzero_pcm() {
        let wav = generate_wav_bytes("focus_complete");
        assert!(wav.len() > 44);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(&wav[36..40], b"data");

        let data_size = u32::from_le_bytes([wav[40], wav[41], wav[42], wav[43]]) as usize;
        assert_eq!(wav.len(), 44 + data_size);

        let has_nonzero_pcm = wav[44..]
            .chunks_exact(2)
            .any(|c| i16::from_le_bytes([c[0], c[1]]) != 0);
        assert!(has_nonzero_pcm, "WAV must contain non-zero PCM samples");

        for kind in ["break_complete", "task_done", "pet", "reminder"] {
            let other = generate_wav_bytes(kind);
            assert!(other.len() > 44, "preset {kind} must emit valid WAV");
            assert_eq!(&other[0..4], b"RIFF");
            assert_eq!(&other[8..12], b"WAVE");
        }
    }
}
