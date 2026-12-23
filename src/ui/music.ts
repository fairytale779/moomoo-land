// 배경음악과 효과음. 음악 파일 없이 브라우저 소리(Web Audio)로 직접 연주한다.
// 곡은 무무랜드용으로 새로 지은 짧은 반복곡. 나중에 진짜 음악 파일이 생기면 바꿔 끼움.

const MUSIC_KEY = 'moomooland.music'; // 켜짐/꺼짐 (게임 저장과 따로)
const SFX_KEY = 'moomooland.sfx';

type Note = [string | null, number]; // [음, 8분음표 몇 개]

interface Song {
  bpm: number;
  /** 멜로디 8마디 (한 마디 = 8분음표 8개) */
  melody: Note[];
  lead: OscillatorType;
  leadVol: number;
  /** 마디마다 화음 [밑음, 5도, 옥타브]. 한 마디에 두 화음이면 반 마디씩 */
  chords: string[][][];
  /** 쿵짝: 밑음·5도를 4분음표로 / 펼침: 화음을 8분음표로 굴림 */
  bass: 'oompah' | 'arp';
  /** 박자 사이 찰랑 소리 */
  ticks: boolean;
  /** 두 마디마다 높은 종소리 */
  bells: string[] | null;
}

/** 농장과 마을: 느긋한 목장 곡 (F장조) */
const FARM: Song = {
  bpm: 100,
  melody: [
    ['A4', 2], ['C5', 1], ['A4', 1], ['G4', 2], ['F4', 2],
    ['D4', 1], ['F4', 1], ['A4', 2], ['G4', 3], [null, 1],
    ['F4', 1], ['G4', 1], ['A4', 1], ['Bb4', 1], ['C5', 2], ['A4', 2],
    ['G4', 2], ['E4', 2], ['C4', 3], [null, 1],
    ['A4', 2], ['C5', 1], ['D5', 1], ['C5', 2], ['A4', 2],
    ['C5', 1], ['A4', 1], ['G4', 1], ['E4', 1], ['A4', 3], [null, 1],
    ['Bb4', 1], ['A4', 1], ['G4', 1], ['F4', 1], ['G4', 1], ['A4', 1], ['G4', 1], ['E4', 1],
    ['F4', 6], [null, 2],
  ],
  lead: 'square',
  leadVol: 0.35,
  chords: [
    [['F2', 'C3']], [['D2', 'A2']], [['Bb1', 'F2']], [['C2', 'G2']],
    [['F2', 'C3']], [['A1', 'E2']], [['Bb1', 'F2'], ['C2', 'G2']], [['F2', 'C3']],
  ],
  bass: 'oompah',
  ticks: true,
  bells: null,
};

/** 수상한 상점: 느리고 신비한 곡 (가단조, 반짝이는 종소리) */
const SHOP: Song = {
  bpm: 76,
  melody: [
    ['E5', 2], ['C5', 1], ['A4', 1], ['B4', 2], ['C5', 2],
    ['A4', 3], [null, 1], ['F4', 2], ['A4', 2],
    ['D5', 2], ['C5', 1], ['A4', 1], ['F4', 2], ['D4', 2],
    ['E4', 2], ['G#4', 2], ['B4', 3], [null, 1],
    ['E5', 2], ['D5', 1], ['C5', 1], ['B4', 2], ['A4', 2],
    ['C5', 3], [null, 1], ['A4', 2], ['F4', 2],
    ['B4', 1], ['C5', 1], ['D5', 1], ['E5', 1], ['G#4', 2], ['B4', 2],
    ['A4', 6], [null, 2],
  ],
  lead: 'triangle',
  leadVol: 0.45,
  chords: [
    [['A2', 'E3', 'A3']], [['F2', 'C3', 'F3']], [['D2', 'A2', 'D3']], [['E2', 'B2', 'G#3']],
    [['A2', 'E3', 'A3']], [['F2', 'C3', 'F3']], [['E2', 'B2', 'G#3']], [['A2', 'E3', 'A3']],
  ],
  bass: 'arp',
  ticks: false,
  bells: ['E6', 'C6', 'A5', 'B5'],
};

const SONGS = { farm: FARM, shop: SHOP };
export type Track = keyof typeof SONGS;

/** 효과음 이름 */
export type Sfx = 'bell' | 'milk' | 'coin' | 'hiccup' | 'heart' | 'pop' | 'build' | 'moo' | 'thump';

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function freq(n: string): number {
  const m = /^([A-G])(b|#)?(\d)$/.exec(n)!;
  const midi = 12 * (Number(m[3]) + 1) + SEMI[m[1]] + (m[2] === 'b' ? -1 : m[2] === '#' ? 1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
}

export class Music {
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer = 0;
  /** 지금 곡이 나가는 통로. 곡을 바꾸면 줄여서 없애고 새로 만듦 */
  private bus: GainNode | null = null;
  private scheduledUntil = 0;
  private track: Track = 'farm';
  on = localStorage.getItem(MUSIC_KEY) !== 'off';
  sfxOn = localStorage.getItem(SFX_KEY) !== 'off';

  constructor() {
    // 폰 브라우저는 화면을 한 번 눌러야 소리를 낼 수 있음
    const unlock = () => {
      if (!this.init()) return;
      void this.ac!.resume();
      if (this.on) this.startSong();
    };
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { capture: true });
    // 다른 앱을 보면 쉼
    document.addEventListener('visibilitychange', () => {
      if (!this.ac) return;
      if (document.hidden) void this.ac.suspend();
      else void this.ac.resume();
    });
  }

  private init(): boolean {
    if (this.ac) return true;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return false;
      this.ac = new AC();
      this.out = this.ac.createGain();
      this.out.gain.value = 0.16;
      // 네모파 소리를 둥글게
      const soft = this.ac.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 2600;
      this.out.connect(soft).connect(this.ac.destination);
      this.noise = this.ac.createBuffer(1, Math.floor(this.ac.sampleRate * 0.25), this.ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      return false; // 소리가 안 되는 브라우저면 조용히 넘어감
    }
  }

  toggle(): boolean {
    this.on = !this.on;
    localStorage.setItem(MUSIC_KEY, this.on ? 'on' : 'off');
    if (this.on) {
      if (this.init()) this.startSong();
    } else this.stopSong();
    return this.on;
  }

  toggleSfx(): boolean {
    this.sfxOn = !this.sfxOn;
    localStorage.setItem(SFX_KEY, this.sfxOn ? 'on' : 'off');
    return this.sfxOn;
  }

  /** 장소에 맞는 곡으로 (상점은 신비한 곡) */
  setTrack(t: Track) {
    if (t === this.track) return;
    this.track = t;
    if (this.timer) {
      this.stopSong();
      this.startSong();
    }
  }

  private startSong() {
    const ac = this.ac;
    if (!ac || this.timer) return;
    this.bus = ac.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(this.out!);
    this.scheduledUntil = ac.currentTime + 0.15;
    this.timer = window.setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  /** 지금 곡을 살짝 줄이며 끝냄 (이미 예약된 음도 같이 사라짐) */
  private stopSong() {
    window.clearInterval(this.timer);
    this.timer = 0;
    const bus = this.bus;
    this.bus = null;
    if (!bus || !this.ac) return;
    const t = this.ac.currentTime;
    bus.gain.setValueAtTime(bus.gain.value, t);
    bus.gain.linearRampToValueAtTime(0, t + 0.4);
    window.setTimeout(() => bus.disconnect(), 600);
  }

  /** 앞으로 1초 동안 칠 음을 미리 예약 (한 바퀴씩) */
  private schedule() {
    const ac = this.ac;
    if (!ac || !this.bus) return;
    const song = SONGS[this.track];
    const loop = song.chords.length * 8 * (60 / song.bpm / 2);
    while (this.scheduledUntil < ac.currentTime + 1) {
      this.playLoop(song, this.scheduledUntil, this.bus);
      this.scheduledUntil += loop;
    }
  }

  private playLoop(song: Song, t0: number, bus: AudioNode) {
    const e8 = 60 / song.bpm / 2;
    let t = t0;
    for (const [n, len] of song.melody) {
      if (n) this.tone(bus, freq(n), t, len * e8 * 0.92, song.lead, song.leadVol);
      t += len * e8;
    }
    song.chords.forEach((chords, bar) => {
      const barT = t0 + bar * 8 * e8;
      const per = 8 / chords.length;
      chords.forEach((ch, ci) => {
        if (song.bass === 'oompah') {
          // 쿵-짝 (밑음, 5도음을 4분음표로 번갈아)
          for (let q = 0; q < per / 2; q++) this.tone(bus, freq(ch[q % 2]), barT + (ci * per + q * 2) * e8, e8 * 1.6, 'triangle', 0.9);
        } else {
          // 화음을 아래위로 굴림: 밑음-5도-옥타브-5도
          const order = [0, 1, 2, 1];
          for (let k = 0; k < per; k++) this.tone(bus, freq(ch[order[k % 4]]), barT + (ci * per + k) * e8, e8 * 1.8, 'sine', 0.55);
        }
      });
      if (song.ticks) for (let e = 1; e < 8; e += 2) this.tick(bus, barT + e * e8, 0.12);
      if (song.bells && bar % 2 === 0) {
        // 반짝 종소리 (두 번 울림, 두 번째는 작게)
        const b = freq(song.bells[(bar / 2) % song.bells.length]);
        this.tone(bus, b, barT + 6 * e8, 1.4, 'sine', 0.22);
        this.tone(bus, b * 2, barT + 6 * e8, 0.8, 'sine', 0.06);
        this.tone(bus, b, barT + 7 * e8, 1.2, 'sine', 0.1);
      }
    });
  }

  private tone(dest: AudioNode, f: number, at: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
    const ac = this.ac!;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(Math.max(vol * 0.5, 0.0002), at + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private tick(dest: AudioNode, at: number, vol: number, hz = 7000, dur = 0.04) {
    const ac = this.ac!;
    const s = ac.createBufferSource();
    s.buffer = this.noise;
    const f = ac.createBiquadFilter();
    f.type = hz > 1000 ? 'highpass' : 'lowpass';
    f.frequency.value = hz;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(at);
    s.stop(at + dur + 0.02);
  }

  // ---------- 효과음 ----------

  /** 효과음 하나 (화면을 한 번도 안 눌렀거나 꺼 두면 조용) */
  sfx(name: Sfx) {
    if (!this.sfxOn || !this.ac || !this.out) return;
    try {
      this.playSfx(name, this.ac.currentTime + 0.01);
    } catch {
      // 소리 하나 못 내도 게임은 계속
    }
  }

  private playSfx(name: Sfx, t: number) {
    const o = this.out!;
    const T = (f: number, at: number, dur: number, type: OscillatorType, vol: number, slide?: number) => this.tone(o, f, t + at, dur, type, vol, slide);
    switch (name) {
      case 'bell': // 딸랑~ : 문에 단 종이 두어 번 흔들림
        for (const [at, v] of [[0, 0.5], [0.12, 0.35], [0.24, 0.2]] as const) {
          T(2093, at, 0.5, 'sine', v);
          T(2637, at + 0.02, 0.45, 'sine', v * 0.6);
          T(4186, at, 0.15, 'sine', v * 0.15);
        }
        break;
      case 'milk': // 쪼록쪼록 : 우유가 두 번 뿜어짐
        T(1100, 0, 0.09, 'square', 0.35, 500);
        T(1250, 0.12, 0.11, 'square', 0.35, 520);
        T(660, 0.26, 0.12, 'sine', 0.4, 990);
        break;
      case 'coin': // 짤랑
        T(1319, 0, 0.07, 'square', 0.4);
        T(1976, 0.07, 0.25, 'square', 0.35);
        break;
      case 'hiccup': // 딸꾹!
        T(320, 0, 0.12, 'sine', 0.6, 820);
        T(820, 0.12, 0.08, 'triangle', 0.3);
        break;
      case 'heart': // 뿅뿅뿅 (쓰다듬기, 손님 하트)
        T(1047, 0, 0.12, 'sine', 0.4);
        T(1319, 0.08, 0.12, 'sine', 0.4);
        T(1568, 0.16, 0.25, 'sine', 0.4);
        break;
      case 'pop': // 뽁 (밭에서 딸기 따기)
        T(500, 0, 0.1, 'sine', 0.6, 1100);
        this.tick(o, t, 0.15, 3000, 0.03);
        break;
      case 'build': // 뚝딱뚝딱
        for (const at of [0, 0.16]) {
          this.tick(o, t + at, 0.6, 600, 0.08);
          T(196, at, 0.08, 'square', 0.3, 120);
        }
        T(784, 0.34, 0.2, 'triangle', 0.35);
        break;
      case 'moo': { // 음메? (들어 올릴 때) : 낮게 떨리는 소리가 살짝 올라감
        const ac = this.ac!;
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(170, t);
        osc.frequency.linearRampToValueAtTime(150, t + 0.25);
        osc.frequency.linearRampToValueAtTime(210, t + 0.5);
        const lfo = ac.createOscillator();
        lfo.frequency.value = 7;
        const lg = ac.createGain();
        lg.gain.value = 6;
        lfo.connect(lg).connect(osc.frequency);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        const g = ac.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5, t + 0.06);
        g.gain.setValueAtTime(0.5, t + 0.35);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        osc.connect(lp).connect(g).connect(o);
        for (const x of [osc, lfo]) {
          x.start(t);
          x.stop(t + 0.6);
        }
        break;
      }
      case 'thump': // 쿵 (내려놓기)
        T(150, 0, 0.15, 'sine', 0.7, 55);
        this.tick(o, t, 0.3, 400, 0.08);
        break;
    }
  }
}
