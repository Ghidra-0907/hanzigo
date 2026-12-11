const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export function playChineseAudio(
  chineseText: string,
  options?: { rate?: number; fallbackTones?: string }
): void {
  const rate = options?.rate ?? 1.0;

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(chineseText);
    utter.lang = 'zh-CN';
    utter.rate = rate;

    const voices = window.speechSynthesis.getVoices();
    const zhVoice = voices.find(
      (v) => v.lang.toLowerCase().startsWith('zh') || v.lang.toLowerCase().includes('chinese')
    );
    if (zhVoice) {
      utter.voice = zhVoice;
    }

    utter.onerror = () => {
      playFallbackToneWav(options?.fallbackTones || '1');
    };

    window.speechSynthesis.speak(utter);
    return;
  }

  playFallbackToneWav(options?.fallbackTones || '1');
}

export function playFallbackToneWav(tones: string): void {
  if (typeof Audio === 'undefined') return;
  const audio = new Audio(`${API_BASE}/audio/tone?tones=${encodeURIComponent(tones)}`);
  audio.play().catch(() => {});
}

export class BrowserVoiceRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private stream: MediaStream | null = null;

  async start(): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Trình duyệt hiện tại không hỗ trợ ghi âm microphone.');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.mediaRecorder = new MediaRecorder(this.stream);
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.mediaRecorder.start();
  }

  async stop(): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('Chưa bắt đầu phiên ghi âm.'));
        return;
      }
      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        if (this.stream) {
          this.stream.getTracks().forEach((t) => t.stop());
          this.stream = null;
        }
        resolve(url);
      };
      this.mediaRecorder.stop();
    });
  }
}
